import { describe, expect, it } from "vitest";
import { ruleId } from "@dvl/core/brand";
import { demoContract } from "../fixtures/contract.js";
import type { AgentTraceEntry, MatchOutcome, Need } from "../src/core/types.js";
import type { ModelClient, ModelRequest } from "./model.js";
import { checkAgentTurn, runAgent, type AgentState, type AgentTurn } from "./agent.js";

const contract = demoContract();
const usage = { inputTokens: 10, outputTokens: 5 };

const n1: Need = { id: "n1", title: "Save", description: "Save the settings", content: ["Save"], behaviours: ["submits the form"] };
const n2: Need = { id: "n2", title: "Date chip", description: "Shows a date", content: ["12 Dec"], behaviours: [] };
const n3: Need = { id: "n3", title: "Time chip", description: "Shows a time", content: ["10:00"], behaviours: [] };
const reuse: MatchOutcome = { needId: "n1", kind: "reuse", components: ["Button"], rationale: "primary action" };
const gap = (id: string): MatchOutcome => ({ needId: id, kind: "gap", components: [], rationale: "nothing fits" });

const turn = (tool: AgentTurn["tool"], needId: string | null = null, question: string | null = null, reason = "next step"): AgentTurn => ({ reason, tool, needId, question });

const state = (over: Partial<AgentState> = {}): AgentState => ({
  request: "Account settings page with a save button",
  needs: [],
  matches: {},
  trees: {},
  specs: {},
  ...over,
});

const cleanFlat = {
  nodes: [
    { key: "root", parent: null, component: "Button", props: [{ name: "variant", value: "primary", kind: "string" }, { name: "onPress", value: "save", kind: "string" }], text: "Save" },
  ],
};
const badFlat = {
  nodes: [
    { key: "root", parent: null, component: "Button", props: [{ name: "variant", value: "primary", kind: "string" }, { name: "onPress", value: "save", kind: "string" }, { name: "tone", value: "loud", kind: "string" }], text: "Save" },
  ],
};
const badge = contract.specs.find((s) => s.id === "badge")!;
const newSpec = { ...badge, id: "date-chip", name: "DateChip" };

/** Tells the model calls apart by the prompt each step uses. */
function kindOf(user: string): string {
  if (user.startsWith("You are the agent that drives the Studio")) return "agent";
  if (user.startsWith("Break this product request")) return "breakdown";
  if (user.startsWith("For each need, decide:")) return "match";
  if (user.startsWith("Build this need from the design system")) return "verify";
  if (user.startsWith("Nothing in the design system covers this need")) return "propose";
  return "other";
}

/** Answers each kind of call from its own list, in order, and records every request. */
function scriptModel(outputs: Record<string, unknown[]>) {
  const requests: { kind: string; req: ModelRequest<unknown> }[] = [];
  const model: ModelClient = {
    async parse<T>(req: ModelRequest<T>) {
      const kind = kindOf(req.user);
      requests.push({ kind, req: req as ModelRequest<unknown> });
      const queue = outputs[kind] ?? [];
      const next = queue.shift();
      if (next === undefined) throw new Error(`unexpected ${kind} call: ${req.user.slice(0, 60)}`);
      if (next && typeof next === "object" && "error" in next) return next as { error: string };
      return { output: next as T, usage };
    },
  };
  return { model, requests };
}

describe("the agent's tool check", () => {
  it("on a fresh request accepts breakdown, ask with a question, and stop; it rejects steps out of order", () => {
    const s = state();
    expect(checkAgentTurn(s, turn("breakdown"))).toEqual([]);
    expect(checkAgentTurn(s, turn("stop"))).toEqual([]);
    expect(checkAgentTurn(s, turn("ask", null, "Which screen do you want?"))).toEqual([]);
    for (const bad of [turn("ask"), turn("match"), turn("verify", "n1"), turn("propose", "n1")]) {
      const findings = checkAgentTurn(s, bad);
      expect(findings.length, bad.tool).toBeGreaterThan(0);
      expect(findings[0].rule).toBe(ruleId("A", 1));
      expect(findings[0].severity).toBe("error");
    }
    expect(checkAgentTurn(s, { ...turn("breakdown"), tool: "deploy" as AgentTurn["tool"] })[0].message).toMatch(/not a tool/);
  });

  it("rejects steps before the inputs they need exist", () => {
    const noMatches = state({ needs: [n1, n2] });
    expect(checkAgentTurn(noMatches, turn("breakdown"))[0].message).toMatch(/already has needs/);
    expect(checkAgentTurn(noMatches, turn("match"))).toEqual([]);
    expect(checkAgentTurn(noMatches, turn("verify", "n1"))[0].message).toMatch(/no match yet/);
    expect(checkAgentTurn(noMatches, turn("propose", "n2"))[0].message).toMatch(/no match yet/);

    const matched = state({ needs: [n1], matches: { n1: reuse } });
    expect(checkAgentTurn(matched, turn("match"))[0].message).toMatch(/already has a match/);
    expect(checkAgentTurn(matched, turn("verify", "n1"))).toEqual([]);
    expect(checkAgentTurn(matched, turn("verify", null))[0].message).toMatch(/needId/);
  });

  it("verifies only reuse/compose needs without a tree, and proposes only the first gap need without a spec", () => {
    const s = state({ needs: [n1, n2, n3], matches: { n1: reuse, n2: gap("n2"), n3: gap("n3") } });
    expect(checkAgentTurn(s, turn("verify", "n1"))).toEqual([]);
    expect(checkAgentTurn(s, turn("verify", "n2"))[0].message).toMatch(/not a need waiting for a tree/);
    expect(checkAgentTurn(s, turn("propose", "n2"))).toEqual([]);
    expect(checkAgentTurn(s, turn("propose", "n3"))[0].message).toMatch(/not the next gap need/);
    expect(checkAgentTurn(s, turn("propose", null))[0].message).toMatch(/next gap need/);

    const firstDone = { ...s, trees: { n1: { component: "Button", props: {} } } };
    expect(checkAgentTurn(firstDone, turn("verify", "n1"))[0].message).toMatch(/no reuse or compose need is waiting/);

    const drafted = { ...s, specs: { n2: newSpec } };
    expect(checkAgentTurn(drafted, turn("propose", "n2"))[0].message).toMatch(/not the next gap need/);
    expect(checkAgentTurn(drafted, turn("propose", "n3"))).toEqual([]);

    const all = { ...s, specs: { n2: newSpec, n3: newSpec } };
    expect(checkAgentTurn(all, turn("propose", "n3"))[0].message).toMatch(/no gap need is waiting/);
  });
});

describe("the agent loop", () => {
  it("runs breakdown, match, verify and propose by itself, then stops at Review new with the spec pending", async () => {
    const m = scriptModel({
      agent: [turn("breakdown"), turn("match"), turn("verify", "n1"), turn("propose", "n2")],
      breakdown: [{ needs: [n1, n2] }],
      match: [{ matches: [reuse, gap("n2")] }],
      verify: [cleanFlat],
      propose: [{ specJson: JSON.stringify(newSpec) }],
    });
    const r = await runAgent(m.model, contract, {
      session: { request: "Account settings with a date chip", title: "Settings", needs: [], matches: {}, trees: {}, specs: {}, designs: {} },
    });

    expect(r.status).toBe("review");
    expect(r.pending?.key).toBe("propose:n2");
    expect(r.pending?.result.findings.filter((f) => f.severity === "error")).toEqual([]);
    expect((r.pending?.result.proposal as { id: string }).id).toBe("date-chip");
    expect(r.session.needs.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(r.session.matches.n2.kind).toBe("gap");
    expect(r.session.trees.n1).toEqual({ component: "Button", props: { variant: "primary", onPress: "save" }, children: ["Save"] });
    expect(r.decisions.map((d) => [d.step, d.action])).toEqual([["breakdown", "agent"], ["match", "agent"], ["verify", "agent"]]);
    expect(r.trace.map((t) => t.tool)).toEqual(["breakdown", "match", "verify", "propose"]);
    expect(r.calls).toBe(8);
    expect(r.usage).toEqual({ inputTokens: 80, outputTokens: 40 });
    expect(m.requests.map((x) => x.kind)).toEqual(["agent", "breakdown", "agent", "match", "agent", "verify", "agent", "propose"]);
  });

  it("sends a rejected pick back to the model, and the retry is recorded in the trace", async () => {
    const m = scriptModel({
      agent: [turn("propose", "n1", null, "try the wrong tool first"), turn("verify", "n1"), turn("stop", null, null, "all done")],
      verify: [cleanFlat],
    });
    const r = await runAgent(m.model, contract, {
      session: { request: "Save button", needs: [n1], matches: { n1: reuse }, trees: {}, specs: {}, designs: {} },
    });
    expect(r.status).toBe("handoff");
    const picks = m.requests.filter((x) => x.kind === "agent");
    expect(picks).toHaveLength(3);
    expect(picks[1].req.user).toContain("no gap need is waiting for a new spec");
    const verifyEntry = r.trace.find((t) => t.tool === "verify")!;
    expect(verifyEntry.ok).toBe(true);
    expect(verifyEntry.attempts).toBe(2);
    expect(verifyEntry.rejections).toHaveLength(1);
    expect(r.session.trees.n1).toBeDefined();
  });

  it("gives up on a turn when the model never picks a valid tool", async () => {
    const m = scriptModel({
      agent: [turn("breakdown"), turn("breakdown"), turn("breakdown"), turn("breakdown")],
    });
    const r = await runAgent(m.model, contract, {
      session: { request: "Save button", needs: [n1], matches: {}, trees: {}, specs: {}, designs: {} },
    });
    expect(r.status).toBe("blocked");
    expect(r.message).toMatch(/could not choose a valid next step/);
    expect(r.trace).toHaveLength(1);
    expect(r.trace[0].ok).toBe(false);
    expect(r.calls).toBe(3);
    expect(m.requests).toHaveLength(3);
  });

  it("asks one question when the request is unclear, and uses the answer on the next run", async () => {
    const question = "Which screen or feature do you want to build?";
    const first = scriptModel({ agent: [turn("ask", null, question)] });
    const asked = await runAgent(first.model, contract, {
      session: { request: "Make it better", title: "", needs: [], matches: {}, trees: {}, specs: {}, designs: {} },
    });
    expect(asked.status).toBe("question");
    expect(asked.question).toBe(question);
    expect(asked.session.needs).toEqual([]);
    expect(first.requests.map((x) => x.kind)).toEqual(["agent"]);

    const second = scriptModel({
      agent: [turn("breakdown"), turn("stop", null, null, "done")],
      breakdown: [{ needs: [n1] }],
    });
    const answer = "A settings page with a save button";
    const resumed = await runAgent(second.model, contract, {
      session: { request: "Make it better", title: "", needs: [], matches: {}, trees: {}, specs: {}, designs: {} },
      answers: [{ question, answer }],
    });
    const firstPick = second.requests.find((x) => x.kind === "agent")!;
    expect(firstPick.req.user).toContain(question);
    expect(firstPick.req.user).toContain(answer);
    expect(resumed.session.needs.map((n) => n.id)).toEqual(["n1"]);
    expect(resumed.status).toBe("stopped");
    expect(resumed.message).toMatch(/match n1/);
  });

  it("stops when verify still has errors after its retries, and hands the failing tree to Verify", async () => {
    const m = scriptModel({
      agent: [turn("verify", "n1"), turn("stop")],
      verify: [badFlat, badFlat, badFlat],
    });
    const r = await runAgent(m.model, contract, {
      session: { request: "Save button", needs: [n1], matches: { n1: reuse }, trees: {}, specs: {}, designs: {} },
    });
    expect(r.status).toBe("blocked");
    expect(r.pending?.key).toBe("verify:n1");
    const findings = r.pending!.result.findings.filter((f) => f.severity === "error");
    expect(findings.map((f) => f.rule)).toEqual([ruleId("C", 2)]);
    expect(r.session.trees.n1).toBeUndefined();
    const entry: AgentTraceEntry | undefined = r.trace.find((t) => t.tool === "verify");
    expect(entry?.ok).toBe(false);
    expect(m.requests.filter((x) => x.kind === "verify")).toHaveLength(3);
    expect(r.decisions).toEqual([]);
  });

  it("routes to Design when the last new spec is approved but Figma has no approval yet", async () => {
    const m = scriptModel({ agent: [turn("stop", null, null, "waiting for the designer")] });
    const r = await runAgent(m.model, contract, {
      session: { request: "Date chip", needs: [n2], matches: { n2: gap("n2") }, trees: {}, specs: { n2: newSpec }, designs: {} },
    });
    expect(r.status).toBe("design");
    expect(r.message).toMatch(/DateChip/);
  });
});
