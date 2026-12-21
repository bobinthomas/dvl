import { checkUsageTree, type ValidationIssue } from "@dvl/validator";
import { buildSheet, slugify } from "../src/core/build-sheet.js";
import { designApproved, figmaFileKey } from "../src/core/design.js";
import { isError, type AgentResponse, type AgentStreamEvent, type MatchOutcome, type Need, type Session, type StepResult } from "../src/core/types.js";
import { runAgent } from "./agent.js";
import { ContractUnavailable, loadContract, validTarget, type FetchFn, type GitHubEnv } from "./contract.js";
import { FigmaError, postDesignComment, readDesign } from "./figma.js";
import { openPullRequest, shortHash } from "./github-pr.js";
import { anthropicClient, PROVIDER_IDS, type ModelClient, type ModelConfig, type ProviderId } from "./model.js";
import { openAiCompatibleClient, PROVIDERS } from "./openai-compat.js";
import { breakdown, checkSpecObject, match, propose, verify } from "./steps.js";

/**
 * The Worker holds no secrets. Visitors bring their own Anthropic key and,
 * optionally, a GitHub token; both arrive as headers on each request and are
 * used for that request only, never stored or logged.
 */
export interface Env {
  /** The design system the setup screen suggests, e.g. set in wrangler.jsonc vars. */
  CONTRACT_REPO: string;
  CONTRACT_BRANCH: string;
  LIMITER?: RateLimit;
  ASSETS?: Fetcher;
}

export interface Deps {
  fetchFn: FetchFn;
  /** Builds a model client from the visitor's provider, model and key. */
  model: (config: ModelConfig) => ModelClient;
  now?: number;
}

const MODEL_STEPS = ["breakdown", "match", "verify", "propose", "agent"];

/** A custom endpoint must be public https: no localhost, private ranges or IP literals. */
function publicHttpsUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^\[.*\]$/.test(host) || /^\d+(\.\d+){3}$/.test(host)) return false;
  return host.includes(".");
}

/** The model settings from the request headers, or why they can't be used. */
function modelConfig(header: (name: string) => string): ModelConfig | { error: string } {
  const provider = (header("x-model-provider") || "anthropic") as ProviderId;
  if (!PROVIDER_IDS.includes(provider)) return { error: `Unknown model provider "${provider}".` };
  const config: ModelConfig = { provider, apiKey: header("x-model-key"), model: header("x-model-name"), baseUrl: provider === "custom" ? header("x-model-base-url") : "" };
  if (provider === "custom" && !publicHttpsUrl(config.baseUrl)) return { error: "The custom base URL must be a public https address." };
  return config;
}

/** The real client for a provider. */
export function modelFor(config: ModelConfig): ModelClient {
  if (config.provider === "anthropic") return anthropicClient(config.apiKey, undefined, config.model || undefined);
  const preset = config.provider === "custom" ? { label: "The custom endpoint", baseUrl: config.baseUrl } : PROVIDERS[config.provider];
  return openAiCompatibleClient({ name: preset.label, baseUrl: preset.baseUrl, apiKey: config.apiKey, model: config.model });
}

const json = (body: unknown, status = 200) => Response.json(body, { status });
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ error, ...extra }, status);

function withCalls<T>(result: StepResult<T>, calls: number) {
  const used = isError(result) ? 1 : result.attempts.length;
  return json({ ...result, calls: calls + used });
}

/** Everything the PR would contain, re-checked on the server: nothing with an error finding leaves the Studio. */
function gateFindings(session: Session, contract: Awaited<ReturnType<typeof loadContract>>): ValidationIssue[] {
  const findings: ValidationIssue[] = [];
  for (const need of session.needs) {
    const tree = session.trees[need.id];
    if (tree && session.matches[need.id]?.kind !== "gap") findings.push(...checkUsageTree(contract.specs, tree, need.title));
    const spec = session.specs[need.id];
    if (spec !== undefined) findings.push(...checkSpecObject(spec, contract));
  }
  return findings.filter((f) => f.severity === "error");
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  try {
    return await route(request, env, deps);
  } catch (err) {
    console.error(JSON.stringify({
      message: "request failed",
      method: request.method,
      path: new URL(request.url).pathname,
      error: err instanceof Error ? err.message : String(err),
    }));
    return fail(500, `Something went wrong on the server: ${(err as Error).message}`);
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The fields each endpoint needs, checked before any model call. */
function missingFields(step: string, body: Record<string, unknown>): string | undefined {
  if (step === "breakdown" && typeof body.request !== "string") return "request";
  if (step === "match" && !Array.isArray(body.needs)) return "needs";
  if ((step === "verify" || step === "propose") && !isObject(body.need)) return "need";
  if (step === "verify" && !(isObject(body.match) && Array.isArray(body.match.components))) return "match";
  if (step === "agent" && !(isObject(body.session) && typeof body.session.request === "string" && Array.isArray(body.session.needs) && isObject(body.session.trees) && isObject(body.session.specs) && isObject(body.session.matches))) return "session";
  if (step === "pr" && !(isObject(body.session) && Array.isArray(body.session.needs) && isObject(body.session.trees) && isObject(body.session.specs) && isObject(body.session.matches))) return "session";
  return undefined;
}

async function route(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) {
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
  }
  if (request.method !== "POST") return fail(405, "Use POST.");
  if (env.LIMITER) {
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = await env.LIMITER.limit({ key: ip });
    if (!success) return fail(429, "Too many requests. Wait a minute and try again.");
  }
  const step = url.pathname.slice("/api/".length);
  if (step === "config") return json({ repo: env.CONTRACT_REPO, branch: env.CONTRACT_BRANCH });

  const header = (name: string) => request.headers.get(name)?.trim() ?? "";
  const modelSettings = modelConfig(header);
  if (MODEL_STEPS.includes(step)) {
    if ("error" in modelSettings) return fail(400, modelSettings.error);
    if (!modelSettings.apiKey) return fail(401, "Add your API key in Settings to run the model.");
  }
  const gh: GitHubEnv = {
    GITHUB_TOKEN: header("x-github-token"),
    CONTRACT_REPO: header("x-contract-repo") || env.CONTRACT_REPO,
    CONTRACT_BRANCH: header("x-contract-branch") || env.CONTRACT_BRANCH,
  };
  const badTarget = validTarget(gh.CONTRACT_REPO, gh.CONTRACT_BRANCH);
  if (badTarget) return fail(400, badTarget);

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return fail(400, "The request body must be JSON.");
  }
  if (!isObject(parsed)) return fail(400, "The request body must be a JSON object.");
  const body = parsed;
  const calls = typeof body.calls === "number" ? body.calls : 0;
  const missing = missingFields(step, body);
  if (missing) return fail(400, `The request is missing a valid "${missing}".`);
  if (step === "pr" && !gh.GITHUB_TOKEN) return fail(400, "Add a GitHub token in Settings to open a pull request, or download the zip instead.");

  // The designer stage talks to Figma, not to GitHub: it needs neither the contract nor a model.
  if (step === "figma") {
    const token = header("x-figma-token");
    if (!token) return fail(400, "Add a Figma token in Settings to send the spec to a designer.");
    const fileKey = figmaFileKey(typeof body.fileKey === "string" ? body.fileKey : header("x-figma-file"));
    if (!fileKey) return fail(400, '"fileKey" must be a Figma file URL or key.');
    if (!isObject(body.spec)) return fail(400, 'The request is missing a valid "spec".');
    try {
      if (body.action === "send") return json({ fileKey, ...(await postDesignComment(deps.fetchFn, token, fileKey, body.spec)) });
      if (body.action === "read") {
        const commentId = typeof body.commentId === "string" && body.commentId ? body.commentId : undefined;
        const tokens = isObject(body.tokens) ? body.tokens : undefined;
        return json({ fileKey, ...(await readDesign(deps.fetchFn, token, fileKey, body.spec, commentId, tokens)) });
      }
      return fail(400, `Unknown Figma action "${String(body.action)}".`);
    } catch (err) {
      if (err instanceof FigmaError) return fail(err.status, err.message);
      throw err;
    }
  }

  let contract;
  try {
    contract = await loadContract(gh, deps.fetchFn, deps.now);
  } catch (err) {
    if (err instanceof ContractUnavailable) return fail(err.status, err.message);
    throw err;
  }
  const model = () => deps.model(modelSettings as ModelConfig);
  const note = typeof body.note === "string" && body.note.trim() ? body.note : undefined;

  switch (step) {
    case "contract":
      return json({ specs: contract.specs, tokens: contract.tokens, ref: contract.ref });
    case "breakdown":
      return withCalls(await breakdown(model(), contract, { request: String(body.request ?? ""), note }), calls);
    case "match":
      return withCalls(await match(model(), contract, { needs: body.needs as Need[], note }), calls);
    case "verify":
      return withCalls(await verify(model(), contract, { need: body.need as Need, match: body.match as MatchOutcome, note }), calls);
    case "propose":
      return withCalls(await propose(model(), contract, { need: body.need as Need, note }), calls);
    case "agent": {
      const session = body.session as Session;
      const answers = (Array.isArray(body.answers) ? body.answers : [])
        .filter(isObject)
        .filter((a) => typeof a.question === "string" && typeof a.answer === "string")
        .map((a) => ({ question: String(a.question).slice(0, 500), answer: String(a.answer).slice(0, 2000) }));
      const maxTurns = typeof body.maxTurns === "number" && Number.isFinite(body.maxTurns) ? body.maxTurns : undefined;
      const wantsStream = body.stream === true || (request.headers.get("accept")?.includes("text/event-stream") ?? false);
      const agentInput = {
        session: {
          request: session.request,
          title: typeof session.title === "string" ? session.title : "",
          needs: session.needs,
          matches: session.matches,
          trees: session.trees,
          specs: session.specs,
          designs: isObject(session.designs) ? session.designs : {},
        },
        answers,
        note,
        maxTurns,
      };
      const startedAt = Date.now();
      if (!wantsStream) {
        const { calls: used, ...result } = await runAgent(model(), contract, agentInput);
        const out: AgentResponse = { ...result, calls: calls + used };
        console.log(JSON.stringify({ message: "agent completed", status: out.status, turns: out.trace.length, calls: used, durationMs: Date.now() - startedAt }));
        return json(out);
      }

      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: AgentStreamEvent) => {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          };
          try {
            const { calls: used, ...result } = await runAgent(model(), contract, {
              ...agentInput,
              onTrace: (entry) => send({ type: "trace", entry }),
            });
            const out: AgentResponse = { ...result, calls: calls + used };
            console.log(JSON.stringify({ message: "agent completed", stream: true, status: out.status, turns: out.trace.length, calls: used, durationMs: Date.now() - startedAt }));
            send({ type: "done", response: out });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error(JSON.stringify({ message: "agent stream failed", error: msg }));
            send({ type: "error", error: `Something went wrong on the server: ${msg}` });
          } finally {
            controller.close();
          }
        },
      });
      return new Response(stream, {
        status: 200,
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache",
          "x-accel-buffering": "no",
        },
      });
    }
    case "pr": {
      const session = body.session as Session;
      // The design gate: a new component can't leave until a person approved it in Figma and Figma has it.
      const designs = session.designs ?? {};
      const undrawn = session.needs.filter((need) => session.specs[need.id] !== undefined && !designApproved(designs[need.id]));
      if (undrawn.length > 0) {
        const names = undrawn.map((need) => String((session.specs[need.id] as { name?: string } | undefined)?.name ?? need.title));
        return fail(422, `The design for ${names.join(", ")} has not come back from Figma. Send it in the Design stage and read the approval before opening a pull request.`);
      }
      const findings = gateFindings(session, contract);
      if (findings.length > 0) return fail(422, "Some proposals still have errors. Fix them before opening a pull request.", { findings });
      const { files, markdown } = buildSheet(session, contract);
      try {
        const pr = await openPullRequest(gh, deps.fetchFn, files, `${slugify(session.title) || "request"}-${shortHash(session.id + JSON.stringify(files))}`, `Studio: ${session.title}`, markdown);
        return json(pr);
      } catch (err) {
        return fail(502, `Couldn't open the pull request: ${(err as Error).message}`);
      }
    }
    default:
      return fail(404, `Unknown endpoint ${url.pathname}.`);
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env, { fetchFn: fetch, model: modelFor });
  },
} satisfies ExportedHandler<Env>;
