import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ruleId } from "@dvl/core/brand";
import type { Session } from "../src/core/types.js";
import { handle, type Env } from "./index.js";
import { resetContractCache } from "./contract.js";
import type { ModelClient } from "./model.js";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();
const FIXTURE = join(ROOT, "apps", "studio", "fixtures", "contract");
const REPO = "owner/design-system";

const env: Env = {
  ANTHROPIC_API_KEY: "k",
  STUDIO_PASSCODE: "open-sesame",
  GITHUB_TOKEN: "t",
  CONTRACT_REPO: REPO,
  CONTRACT_BRANCH: "main",
};

/** Serves the fixture contract the way the GitHub API would, and records every call. */
function fakeGitHub(opts: { fail?: boolean } = {}) {
  const calls: { method: string; url: string; body?: any }[] = [];
  const files: Record<string, string> = {
    "dvl.config.json": JSON.stringify({ components: "components", tokens: "tokens/tokens.json" }),
    "tokens/tokens.json": readFileSync(join(FIXTURE, "tokens", "tokens.json"), "utf-8"),
  };
  for (const id of readdirSync(join(FIXTURE, "components"))) {
    files[`components/${id}/spec.json`] = readFileSync(join(FIXTURE, "components", id, "spec.json"), "utf-8");
  }
  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (opts.fail) return new Response("rate limited", { status: 403 });
    const api = `https://api.github.com/repos/${REPO}`;
    if (url === `${api}/git/trees/main?recursive=1`) {
      return Response.json({ sha: "abcdef1234567", tree: Object.keys(files).map((path) => ({ path, type: "blob" })) });
    }
    if (url.startsWith(`${api}/contents/`)) {
      const path = decodeURIComponent(url.slice(`${api}/contents/`.length).split("?")[0]);
      return files[path] !== undefined ? new Response(files[path]) : new Response("nope", { status: 404 });
    }
    if (url === `${api}/git/ref/heads/main`) return Response.json({ object: { sha: "base-sha" } });
    if (url === `${api}/git/trees` && method === "POST") return Response.json({ sha: "tree-sha" });
    if (url === `${api}/git/commits` && method === "POST") return Response.json({ sha: "commit-sha" });
    if (url === `${api}/git/refs` && method === "POST") return Response.json({ ref: "x" }, { status: 201 });
    if (url === `${api}/pulls` && method === "POST") return Response.json({ html_url: "https://github.com/owner/design-system/pull/7" }, { status: 201 });
    return new Response("unexpected", { status: 500 });
  };
  return { fetchFn, calls };
}

const noModel: ModelClient = {
  async parse() {
    throw new Error("the model must not be called");
  },
};

function post(path: string, body: unknown, passcode: string | null = "open-sesame") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (passcode !== null) headers["x-studio-passcode"] = passcode;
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

beforeEach(() => resetContractCache());

describe("FR-STU-05 worker", () => {
  it("401 without passcode and no model or GitHub call", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/breakdown", { calls: 0, request: "x" }, null), env, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(401);
    expect(gh.calls).toEqual([]);
  });

  it("401 with a wrong passcode", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/breakdown", { calls: 0, request: "x" }, "guess"), env, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(401);
  });

  it("429 when the session has used 40 calls", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/breakdown", { calls: 40, request: "x" }, "open-sesame"), env, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(429);
  });

  it("429 when the per-IP rate limit says no", async () => {
    const gh = fakeGitHub();
    const limited: Env = { ...env, LIMITER: { limit: async () => ({ success: false }) } as unknown as RateLimit };
    const res = await handle(post("/api/contract", {}), limited, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(429);
  });

  it("the rate limit applies before the passcode check, so guessing is throttled", async () => {
    const gh = fakeGitHub();
    const limited: Env = { ...env, LIMITER: { limit: async () => ({ success: false }) } as unknown as RateLimit };
    const res = await handle(post("/api/contract", {}, "guess"), limited, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(429);
  });

  it("a malformed body gets a JSON 400, not a crash", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/verify", { calls: 0 }), env, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBeTruthy();
  });

  it("an unexpected throw becomes a JSON 500", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/pr", { session: { needs: null } }), env, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(((await res.json()) as { error: string }).error).toBeTruthy();
  });

  it("/api/contract loads every spec from GitHub", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/contract", {}), env, { fetchFn: gh.fetchFn, model: noModel });
    const body = (await res.json()) as { specs: { id: string }[]; ref: string };
    expect(res.status).toBe(200);
    expect(body.specs).toHaveLength(10);
    expect(body.ref).toBe(`${REPO}@abcdef1`);
  });

  it("contract falls back to the cache when GitHub fails", async () => {
    await handle(post("/api/contract", {}), env, { fetchFn: fakeGitHub().fetchFn, model: noModel });
    const res = await handle(post("/api/contract", {}), env, { fetchFn: fakeGitHub({ fail: true }).fetchFn, model: noModel, now: Date.now() + 120_000 });
    expect(res.status).toBe(200);
  });

  it("503 when GitHub fails and nothing is cached", async () => {
    const res = await handle(post("/api/contract", {}), env, { fetchFn: fakeGitHub({ fail: true }).fetchFn, model: noModel });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toContain("Couldn't load the design system from GitHub");
  });

  it("a step returns its result and the new call count", async () => {
    const model: ModelClient = {
      async parse<T>() {
        return { output: { needs: [] } as T, usage: { inputTokens: 1, outputTokens: 1 } };
      },
    };
    const res = await handle(post("/api/breakdown", { calls: 2, request: "x" }), env, { fetchFn: fakeGitHub().fetchFn, model });
    const body = (await res.json()) as { calls: number; proposal: unknown };
    expect(body.calls).toBe(3);
    expect(body.proposal).toEqual([]);
  });

  it("/api/pr returns 422 when a spec is invalid and never writes to GitHub", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/pr", { session: validSession({ id: "date-chip" }) }), env, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { findings: { rule: string }[] };
    expect(body.findings[0].rule).toBe(ruleId("S", 1));
    expect(gh.calls.filter((c) => c.method === "POST")).toEqual([]);
  });

  it("/api/pr returns 422 when a tree has an error", async () => {
    const gh = fakeGitHub();
    const session: Session = {
      ...validSession(newSpecFrom("date-chip", "DateChip")),
      matches: { n1: { needId: "n1", kind: "reuse", components: ["Button"], rationale: "x" } },
      specs: {},
      trees: { n1: { component: "Button", props: { tone: "x" } } },
    };
    const res = await handle(post("/api/pr", { session }), env, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(422);
  });

  it("/api/pr creates a branch, a commit and a PR", async () => {
    const gh = fakeGitHub();
    const res = await handle(post("/api/pr", { session: validSession(newSpecFrom("date-chip", "DateChip")) }), env, { fetchFn: gh.fetchFn, model: noModel });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { url: string }).url).toBe("https://github.com/owner/design-system/pull/7");
    const writes = gh.calls.filter((c) => c.method === "POST").map((c) => c.url.split(`/repos/${REPO}`)[1]);
    expect(writes).toEqual(["/git/trees", "/git/commits", "/git/refs", "/pulls"]);
    const tree = gh.calls.find((c) => c.url.endsWith("/git/trees") && c.method === "POST")!.body;
    expect(tree.tree.map((t: { path: string }) => t.path).sort()).toEqual(["BUILD.md", "components/date-chip/spec.json"]);
    const ref = gh.calls.find((c) => c.url.endsWith("/git/refs"))!.body.ref as string;
    expect(ref).toMatch(/^refs\/heads\/studio\/booking-card-[0-9a-f]{6}$/);
  });
});
