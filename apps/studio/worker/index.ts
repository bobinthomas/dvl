import { checkUsageTree, type ValidationIssue } from "@dvl/validator";
import { buildSheet, slugify } from "../src/core/build-sheet.js";
import { isError, type MatchOutcome, type Need, type Session, type StepResult } from "../src/core/types.js";
import { ContractUnavailable, loadContract, validTarget, type FetchFn, type GitHubEnv } from "./contract.js";
import { openPullRequest, shortHash } from "./github-pr.js";
import { anthropicClient, type ModelClient } from "./model.js";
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
  /** Builds a model client from the visitor's key. */
  model: (apiKey: string) => ModelClient;
  now?: number;
}

const MODEL_STEPS = ["breakdown", "match", "verify", "propose"];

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
    console.error(err);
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
  const apiKey = header("x-anthropic-key");
  if (MODEL_STEPS.includes(step) && !apiKey) return fail(401, "Add your Anthropic API key in Settings to run the model.");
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

  let contract;
  try {
    contract = await loadContract(gh, deps.fetchFn, deps.now);
  } catch (err) {
    if (err instanceof ContractUnavailable) return fail(err.status, err.message);
    throw err;
  }
  const model = () => deps.model(apiKey);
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
    case "pr": {
      const session = body.session as Session;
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
    return handle(request, env, { fetchFn: fetch, model: anthropicClient });
  },
} satisfies ExportedHandler<Env>;
