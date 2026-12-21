import { describe, expect, it } from "vitest";
import { demoContract } from "../fixtures/contract.js";
import type { AgentStreamEvent, MatchOutcome, Need } from "../src/core/types.js";
import { handle, type Deps, type Env } from "./index.js";
import { readDesign } from "./figma.js";
import type { ModelClient } from "./model.js";

const contract = demoContract();
const env: Env = { CONTRACT_REPO: "acme/ds", CONTRACT_BRANCH: "main" };
const usage = { inputTokens: 10, outputTokens: 5 };

function kindOf(user: string): string {
  if (user.startsWith("You are the agent that drives the Studio")) return "agent";
  if (user.startsWith("Break this product request")) return "breakdown";
  if (user.startsWith("For each need, decide:")) return "match";
  if (user.startsWith("Build this need from the design system")) return "verify";
  return "other";
}

function fakeGitHub() {
  const fetchFn: Deps["fetchFn"] = async (input) => {
    const url = String(input);
    if (url.endsWith("/commits/main")) return new Response("a".repeat(40));
    if (url.includes("/git/trees/")) {
      return Response.json({
        tree: [
          { path: "dvl.config.json", type: "blob" },
          { path: "tokens/tokens.json", type: "blob" },
          ...contract.specs.map((s) => ({ path: `components/${s.id}/spec.json`, type: "blob" })),
        ],
      });
    }
    if (url.includes("/contents/dvl.config.json")) return Response.json({ components: "./components", tokens: "./tokens/tokens.json" });
    if (url.includes("/contents/tokens/tokens.json")) return Response.json(contract.tokens);
    const m = /\/contents\/components\/([^/]+)\/spec\.json/.exec(url);
    if (m) {
      const spec = contract.specs.find((s) => s.id === m[1]);
      if (spec) return Response.json(spec);
    }
    return new Response("not found", { status: 404 });
  };
  return fetchFn;
}

describe("SSE streaming on POST /api/agent", () => {
  it("streams trace events live and finishes with a done response", async () => {
    const n1: Need = { id: "n1", title: "Save", description: "Save button", content: ["Save"], behaviours: [] };
    const m1: MatchOutcome = { needId: "n1", kind: "reuse", components: ["Button"], rationale: "action" };
    const outputs: Record<string, unknown[]> = {
      agent: [
        { reason: "split", tool: "breakdown", needId: null, question: null },
        { reason: "scan", tool: "match", needId: null, question: null },
        { reason: "done", tool: "stop", needId: null, question: null },
      ],
      breakdown: [{ needs: [n1] }],
      match: [{ matches: [m1] }],
    };
    const model: ModelClient = {
      async parse(req) {
        const next = outputs[kindOf(req.user)]?.shift();
        if (next === undefined) throw new Error("unexpected call");
        return { output: next as never, usage };
      },
    };
    const req = new Request("https://studio.test/api/agent", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        "x-model-key": "sk-ant-test",
        "x-github-token": "ghp_test",
      },
      body: JSON.stringify({
        session: { id: "s1", title: "Save", request: "A save button", needs: [], matches: {}, trees: {}, specs: {}, designs: {}, log: [], calls: 0 },
      }),
    });

    const res = await handle(req, env, { fetchFn: fakeGitHub(), model: () => model });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const text = await res.text();
    const events = text
      .split("\n\n")
      .map((chunk) => chunk.trim())
      .filter((chunk) => chunk.startsWith("data:"))
      .map((chunk) => JSON.parse(chunk.slice(5).trim()) as AgentStreamEvent);

    expect(events.map((e) => e.type)).toEqual(["trace", "trace", "trace", "done"]);
    const done = events[events.length - 1];
    expect(done.type).toBe("done");
    if (done.type === "done") {
      expect(done.response.trace).toHaveLength(3);
      expect(done.response.trace.map((t) => t.tool)).toEqual(["breakdown", "match", "stop"]);
    }
  });
});

describe("Figma readDesign token diff and thumbnail", () => {
  it("attaches matched/unmatched tokens and a safe https thumbnail URL", async () => {
    const fetchFn: Deps["fetchFn"] = async (input) => {
      const url = String(input);
      if (url.endsWith("/files/FILE12345678")) {
        return Response.json({
          document: {
            name: "Doc",
            type: "DOCUMENT",
            children: [
              {
                id: "10:1",
                name: "DateChip",
                type: "COMPONENT_SET",
                children: [
                  {
                    id: "10:2",
                    name: "Tone=Normal",
                    type: "COMPONENT",
                    boundVariables: {
                      fills: [{ type: "VARIABLE_ALIAS", id: "VariableID:1" }, { type: "VARIABLE_ALIAS", id: "VariableID:2" }],
                    },
                  },
                ],
              },
            ],
          },
        });
      }
      if (url.endsWith("/files/FILE12345678/variables/local")) {
        return Response.json({
          meta: {
            variables: {
              "VariableID:1": { name: "color/brand/blue/500" },
              "VariableID:2": { name: "color/custom/rogue" },
            },
          },
        });
      }
      if (url.includes("/images/FILE12345678")) {
        return Response.json({ images: { "10:1": "https://figma-alpha-api.s3.us-west-2.amazonaws.com/thumb.png" } });
      }
      return new Response("not found", { status: 404 });
    };

    const res = await readDesign(
      fetchFn,
      "figd_test",
      "FILE12345678",
      { name: "DateChip", props: [{ name: "tone", values: ["normal"] }] },
      undefined,
      contract.tokens
    );

    expect(res.check.ok).toBe(true);
    expect(res.check.nodeId).toBe("10:1");
    expect(res.check.thumbnailUrl).toBe("https://figma-alpha-api.s3.us-west-2.amazonaws.com/thumb.png");
    expect(res.check.matchedTokens).toEqual([{ token: "color.brand.blue.500", figmaName: "color/brand/blue/500" }]);
    expect(res.check.unmatchedTokens).toEqual(["color/custom/rogue"]);
  });

  it("ignores non-https image URLs and 403 variables responses gracefully", async () => {
    const fetchFn: Deps["fetchFn"] = async (input) => {
      const url = String(input);
      if (url.endsWith("/files/FILE12345678")) {
        return Response.json({
          document: {
            name: "Doc",
            type: "DOCUMENT",
            children: [{ id: "10:1", name: "DateChip", type: "COMPONENT", boundVariables: { fills: { id: "VariableID:1" } } }],
          },
        });
      }
      if (url.endsWith("/variables/local")) return new Response("forbidden", { status: 403 });
      if (url.includes("/images/")) return Response.json({ images: { "10:1": "javascript:alert(1)" } });
      return new Response("not found", { status: 404 });
    };
    const res = await readDesign(fetchFn, "figd_test", "FILE12345678", { name: "DateChip" }, undefined, contract.tokens);
    expect(res.check.ok).toBe(true);
    expect(res.check.thumbnailUrl).toBeUndefined();
    expect(res.check.matchedTokens).toBeUndefined();
  });
});
