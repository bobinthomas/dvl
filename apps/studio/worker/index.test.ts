import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { CONFIG_FILE, ruleId } from "@dvl/core/brand";
import type { Session } from "../src/core/types.js";
import { handle, type Deps, type Env } from "./index.js";
import { resetContractCache } from "./contract.js";
import type { ModelClient } from "./model.js";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();
const FIXTURE = join(ROOT, "apps", "studio", "fixtures", "contract");
const REPO = "owner/design-system";
const SHA = "abcdef1234567890";

/** The Worker holds no secrets: only the default repo the setup screen suggests. */
const env: Env = { CONTRACT_REPO: REPO, CONTRACT_BRANCH: "main" };

interface Call {
  method: string;
  url: string;
  auth: string | null;
  body?: any;
}

/**
 * Serves the fixture contract the way GitHub would, and records every call.
 * `private` repos answer 404 to requests without a token, as GitHub does.
 */
function fakeGitHub(opts: { fail?: number; private?: boolean; repo?: string; noConfig?: boolean } = {}) {
  const repo = opts.repo ?? REPO;
  const calls: Call[] = [];
  const files: Record<string, string> = {
    "tokens/tokens.json": readFileSync(join(FIXTURE, "tokens", "tokens.json"), "utf-8"),
  };
  if (!opts.noConfig) files[CONFIG_FILE] = JSON.stringify({ components: "components", tokens: "tokens/tokens.json" });
  for (const id of readdirSync(join(FIXTURE, "components"))) {
    files[`components/${id}/spec.json`] = readFileSync(join(FIXTURE, "components", id, "spec.json"), "utf-8");
  }
  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const auth = headers.get("authorization");
    calls.push({ method, url, auth, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (opts.fail) return new Response("nope", { status: opts.fail });
    if (opts.private && !auth) return new Response("Not Found", { status: 404 });
    const api = `https://api.github.com/repos/${repo}`;
    const raw = `https://raw.githubusercontent.com/${repo}/${SHA}/`;
    if (url === `${api}/commits/main` && headers.get("accept") === "application/vnd.github.sha") return new Response(SHA);
    if (url === `${api}/git/trees/${SHA}?recursive=1`) {
      return Response.json({ sha: "tree-sha", tree: Object.keys(files).map((path) => ({ path, type: "blob" })) });
    }
    if (url.startsWith(`${api}/contents/`) && url.endsWith(`?ref=${SHA}`)) {
      const path = decodeURIComponent(url.slice(`${api}/contents/`.length).split("?")[0]);
      return files[path] !== undefined ? new Response(files[path]) : new Response("nope", { status: 404 });
    }
    if (url.startsWith(raw)) {
      const path = url.slice(raw.length);
      return files[path] !== undefined ? new Response(files[path]) : new Response("404: Not Found", { status: 404 });
    }
    if (url === `${api}/git/ref/heads/main`) return Response.json({ object: { sha: "base-sha" } });
    if (url === `${api}/git/trees` && method === "POST") return Response.json({ sha: "tree-sha" });
    if (url === `${api}/git/commits` && method === "POST") return Response.json({ sha: "commit-sha" });
    if (url === `${api}/git/refs` && method === "POST") return Response.json({ ref: "x" }, { status: 201 });
    if (url === `${api}/pulls` && method === "POST") return Response.json({ html_url: `https://github.com/${repo}/pull/7` }, { status: 201 });
    return new Response("unexpected", { status: 500 });
  };
  return { fetchFn, calls };
}

const noModel = (): ModelClient => ({
  async parse() {
    throw new Error("the model must not be called");
  },
});

function deps(fetchFn: Deps["fetchFn"], model: Deps["model"] = noModel, now?: number): Deps {
  return { fetchFn, model, now };
}

interface Keys {
  anthropic?: string;
  github?: string;
  repo?: string;
  branch?: string;
}

function post(path: string, body: unknown, keys: Keys = { anthropic: "sk-ant-test" }) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (keys.anthropic) headers["x-anthropic-key"] = keys.anthropic;
  if (keys.github) headers["x-github-token"] = keys.github;
  if (keys.repo) headers["x-contract-repo"] = keys.repo;
  if (keys.branch) headers["x-contract-branch"] = keys.branch;
  return new Request(`https://studio.test${path}`, { method: "POST", headers, body: JSON.stringify(body) });
}

const validSession = (spec: unknown): Session => ({
  id: "abc123",
  title: "Booking card",
  request: "A booking card",
  needs: [{ id: "n1", title: "Date chip", description: "date", content: [], behaviours: [] }],
  matches: { n1: { needId: "n1", kind: "gap", components: [], rationale: "nothing shows a date" } },
  trees: {},
  specs: { n1: spec },
  log: [{ step: "propose", needId: "n1", action: "approve", summary: "Approved DateChip" }],
  calls: 3,
});

function newSpecFrom(id: string, name: string) {
  const badge = JSON.parse(readFileSync(join(FIXTURE, "components", "badge", "spec.json"), "utf-8"));
  return { ...badge, id, name };
}

const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error;

beforeEach(() => resetContractCache());

describe("FR-STU-05 worker: bring your own key", () => {
  it("/api/config returns the default repo and branch without any key", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/config", {}, {}), env, deps(gh.fetchFn));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ repo: REPO, branch: "main" });
    expect(gh.calls).toEqual([]);
  });

  it("a model step without an Anthropic key is 401, with no model or GitHub call", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/breakdown", { request: "x" }, {}), env, deps(gh.fetchFn));
    expect(res.status).toBe(401);
    expect(await errorOf(res)).toMatch(/Anthropic API key/);
    expect(gh.calls).toEqual([]);
  });

  it("the model is built from the visitor's key", async () => {
    const keys: string[] = [];
    const model = (key: string): ModelClient => {
      keys.push(key);
      return {
        async parse<T>() {
          return { output: { needs: [] } as T, usage: { inputTokens: 1, outputTokens: 1 } };
        },
      };
    };
    const res = await handle(post("/api/breakdown", { calls: 2, request: "x" }, { anthropic: "sk-ant-visitor" }), env, deps(fakeGitHub().fetchFn, model));
    expect(res.status).toBe(200);
    expect(keys).toEqual(["sk-ant-visitor"]);
    const body = (await res.json()) as { calls: number; proposal: unknown };
    expect(body.calls).toBe(3);
    expect(body.proposal).toEqual([]);
  });

  it("there is no call cap: the visitor pays for their own calls", async () => {
    const model = (): ModelClient => ({
      async parse<T>() {
        return { output: { needs: [] } as T, usage: { inputTokens: 1, outputTokens: 1 } };
      },
    });
    const res = await handle(post("/api/breakdown", { calls: 500, request: "x" }), env, deps(fakeGitHub().fetchFn, model));
    expect(res.status).toBe(200);
  });

  it("/api/contract needs no Anthropic key and reads a public repo without a token", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/contract", {}, {}), env, deps(gh.fetchFn));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { specs: { id: string }[]; ref: string };
    expect(body.specs).toHaveLength(10);
    expect(body.ref).toBe(`${REPO}@${SHA.slice(0, 7)}`);
    expect(gh.calls.every((c) => c.auth === null)).toBe(true);
    // File contents come from raw.githubusercontent.com, which doesn't spend the anonymous API quota.
    expect(gh.calls.filter((c) => c.url.startsWith("https://api.github.com")).length).toBe(2);
  });

  it("a GitHub token is sent to GitHub and reads a private repo", async () => {
    const gh = fakeGitHub({ private: true });
    const res = await handle(post("/api/contract", {}, { github: "ghp_visitor" }), env, deps(gh.fetchFn));
    expect(res.status).toBe(200);
    expect(gh.calls.every((c) => c.auth === "Bearer ghp_visitor")).toBe(true);
  });

  it("the repo and branch come from the visitor", async () => {
    const gh = fakeGitHub({ repo: "acme/tokens-and-parts" });
    const res = await handle(post("/api/contract", {}, { repo: "acme/tokens-and-parts", branch: "main" }), env, deps(gh.fetchFn));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ref: string }).ref).toMatch(/^acme\/tokens-and-parts@/);
  });

  it.each(["../../etc", "owner/name/extra", "owner", "owner/na me", "owner/..", "o?x/y"])("a malformed repo %j is 400 and never reaches GitHub", async (repo) => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/contract", {}, { repo }), env, deps(gh.fetchFn));
    expect(res.status).toBe(400);
    expect(gh.calls).toEqual([]);
  });

  it.each(["../main", "a b", "main?x=1", "/main", "main..x"])("a malformed branch %j is 400 and never reaches GitHub", async (branch) => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/contract", {}, { branch }), env, deps(gh.fetchFn));
    expect(res.status).toBe(400);
    expect(gh.calls).toEqual([]);
  });

  it("a private repo read with a token is never served from cache to a request without it", async () => {
    await handle(post("/api/contract", {}, { github: "ghp_owner" }), env, deps(fakeGitHub({ private: true }).fetchFn));
    const res = await handle(post("/api/contract", {}, {}), env, deps(fakeGitHub({ private: true }).fetchFn));
    expect(res.status).toBe(404);
  });

  it("a repo that isn't found says so and hints at a token", async () => {
    const res = await handle(post("/api/contract", {}, {}), env, deps(fakeGitHub({ private: true }).fetchFn));
    expect(res.status).toBe(404);
    expect(await errorOf(res)).toMatch(/Couldn't find owner\/design-system.*token/);
  });

  it("a repo without the config file says it isn't set up", async () => {
    const res = await handle(post("/api/contract", {}, {}), env, deps(fakeGitHub({ noConfig: true }).fetchFn));
    expect(res.status).toBe(422);
    expect(await errorOf(res)).toContain(CONFIG_FILE);
  });

  it("GitHub rate-limiting anonymous reads suggests adding a token", async () => {
    const res = await handle(post("/api/contract", {}, {}), env, deps(fakeGitHub({ fail: 403 }).fetchFn));
    expect(res.status).toBe(503);
    expect(await errorOf(res)).toMatch(/token/);
  });

  it("GitHub rejecting the visitor's token is 401, so the setup screen reopens", async () => {
    const res = await handle(post("/api/contract", {}, { github: "ghp_bad" }), env, deps(fakeGitHub({ fail: 401 }).fetchFn));
    expect(res.status).toBe(401);
    expect(await errorOf(res)).toMatch(/GitHub rejected/);
  });

  it("contract falls back to the cache when GitHub fails", async () => {
    await handle(post("/api/contract", {}), env, deps(fakeGitHub().fetchFn));
    const res = await handle(post("/api/contract", {}), env, deps(fakeGitHub({ fail: 500 }).fetchFn, noModel, Date.now() + 120_000));
    expect(res.status).toBe(200);
  });

  it("503 when GitHub fails and nothing is cached", async () => {
    const res = await handle(post("/api/contract", {}), env, deps(fakeGitHub({ fail: 500 }).fetchFn));
    expect(res.status).toBe(503);
    expect(await errorOf(res)).toContain("Couldn't load the design system from GitHub");
  });

  it("429 when the per-IP rate limit says no", async () => {
    const limited: Env = { ...env, LIMITER: { limit: async () => ({ success: false }) } as unknown as RateLimit };
    const res = await handle(post("/api/contract", {}), limited, deps(fakeGitHub().fetchFn));
    expect(res.status).toBe(429);
  });

  it("a malformed body gets a JSON 400, not a crash", async () => {
    const res = await handle(post("/api/verify", { calls: 0 }), env, deps(fakeGitHub().fetchFn));
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toBeTruthy();
  });

  it("an unexpected throw becomes a JSON error", async () => {
    const res = await handle(post("/api/pr", { session: { needs: null } }, { github: "ghp_x" }), env, deps(fakeGitHub().fetchFn));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await errorOf(res)).toBeTruthy();
  });
});

describe("FR-STU-05 pull request", () => {
  it("/api/pr without a GitHub token is 400 and never writes", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/pr", { session: validSession(newSpecFrom("date-chip", "DateChip")) }, {}), env, deps(gh.fetchFn));
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toMatch(/GitHub token/);
    expect(gh.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("/api/pr returns 422 when a spec is invalid and never writes to GitHub", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/pr", { session: validSession({ id: "date-chip" }) }, { github: "ghp_x" }), env, deps(gh.fetchFn));
    expect(res.status).toBe(422);
    const body = (await res.json()) as { findings: { rule: string }[] };
    expect(body.findings[0].rule).toBe(ruleId("S", 1));
    expect(gh.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("/api/pr returns 422 when a tree has an error", async () => {
    const session: Session = {
      ...validSession(newSpecFrom("date-chip", "DateChip")),
      matches: { n1: { needId: "n1", kind: "reuse", components: ["Button"], rationale: "x" } },
      specs: {},
      trees: { n1: { component: "Button", props: { tone: "x" } } },
    };
    const res = await handle(post("/api/pr", { session }, { github: "ghp_x" }), env, deps(fakeGitHub().fetchFn));
    expect(res.status).toBe(422);
  });

  it("/api/pr creates a branch, a commit and a PR on the visitor's repo with the visitor's token", async () => {
    const gh = fakeGitHub({ repo: "acme/parts" });
    const res = await handle(post("/api/pr", { session: validSession(newSpecFrom("date-chip", "DateChip")) }, { github: "ghp_visitor", repo: "acme/parts" }), env, deps(gh.fetchFn));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { url: string }).url).toBe("https://github.com/acme/parts/pull/7");
    const writes = gh.calls.filter((c) => c.method === "POST");
    expect(writes.map((c) => c.url.split("/repos/acme/parts")[1])).toEqual(["/git/trees", "/git/commits", "/git/refs", "/pulls"]);
    expect(writes.every((c) => c.auth === "Bearer ghp_visitor")).toBe(true);
    const tree = writes[0].body;
    expect(tree.tree.map((t: { path: string }) => t.path).sort()).toEqual(["BUILD.md", "components/date-chip/spec.json"]);
    const ref = gh.calls.find((c) => c.url.endsWith("/git/refs"))!.body.ref as string;
    expect(ref).toMatch(/^refs\/heads\/studio\/booking-card-[0-9a-f]{6}$/);
  });
});
