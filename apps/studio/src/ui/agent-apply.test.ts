import { describe, expect, it } from "vitest";
import { ruleId } from "@dvl/core/brand";
import type { AgentResponse, AgentTraceEntry, Session, StepResult } from "../core/types.js";
import { newSession, type Saved } from "./session-store.js";
import { applyAgent } from "./agent-apply.js";

const need = (id: string, title = id) => ({ id, title, description: "", content: [], behaviours: [] });

function savedWith(over: Partial<Session> = {}): Saved {
  return {
    ...newSession(),
    stage: "request",
    session: {
      ...newSession().session,
      id: "s1",
      title: "Booking card",
      request: "A booking card",
      needs: [need("n1", "Save"), need("n2", "Date chip")],
      matches: {
        n1: { needId: "n1", kind: "reuse", components: ["Button"], rationale: "" },
        n2: { needId: "n2", kind: "gap", components: [], rationale: "" },
      },
      ...over,
    },
  };
}

const trace: AgentTraceEntry = { tool: "breakdown", reason: "split the request", ok: true, summary: "Broke it into 2 needs" };
const clean: Exclude<StepResult<unknown>, { error: string }> = {
  proposal: { id: "date-chip", name: "DateChip" },
  findings: [],
  attempts: [{ proposal: {}, findings: [] }],
  usage: { inputTokens: 10, outputTokens: 5 },
};

function response(over: Partial<AgentResponse>): AgentResponse {
  return {
    status: "stopped",
    message: "Stopped.",
    session: { needs: [], matches: {}, trees: {} },
    decisions: [],
    trace: [trace],
    usage: { inputTokens: 10, outputTokens: 5 },
    calls: 4,
    ...over,
  };
}

describe("applying an agent run to the Studio", () => {
  it("keeps the trace, checks and decisions, and opens Review new with the pending spec", () => {
    const saved = savedWith();
    const res = response({
      status: "review",
      message: "Review the new spec.",
      session: {
        needs: saved.session.needs,
        matches: saved.session.matches,
        trees: { n1: { component: "Button", props: {} } },
      },
      decisions: [{ step: "verify", needId: "n1", action: "agent", summary: "Button for Save" }],
      pending: { key: "propose:n2", result: clean },
    });
    const next = applyAgent(saved, res);
    expect(next.stage).toBe("create");
    expect(next.createCursor).toBe(0);
    expect(next.pending).toMatchObject({ key: "propose:n2", proposal: { id: "date-chip" } });
    expect(next.session.trees.n1).toEqual({ component: "Button", props: {} });
    expect(next.session.log).toEqual([{ step: "verify", needId: "n1", action: "agent", summary: "Button for Save" }]);
    expect(next.session.calls).toBe(4);
    expect(next.agent?.trace).toEqual([trace]);
    expect(next.agent?.message).toBe("Review the new spec.");
  });

  it("opens Verify with the failing tree when verify stopped on errors", () => {
    const saved = savedWith();
    const failed: Exclude<StepResult<unknown>, { error: string }> = {
      proposal: { component: "Button", props: { tone: "loud" } },
      findings: [{ rule: ruleId("C", 2), severity: "error", file: "Save", pointer: "/props/tone", message: "tone is not a declared prop", fix: "remove tone" }],
      attempts: [],
      usage: { inputTokens: 1, outputTokens: 1 },
    };
    const next = applyAgent(saved, response({ status: "blocked", pending: { key: "verify:n1", result: failed } }));
    expect(next.stage).toBe("verify");
    expect(next.cursor).toBe(0);
    expect(next.pending).toMatchObject({ key: "verify:n1", findings: failed.findings });
  });

  it("goes to Design, then to Storybook, when the agent reaches those gates", () => {
    const saved = savedWith();
    expect(applyAgent(saved, response({ status: "design" })).stage).toBe("design");
    expect(applyAgent(saved, response({ status: "handoff" })).stage).toBe("handoff");
  });

  it("keeps the stage and stores the question while waiting for an answer", () => {
    const saved = savedWith();
    const next = applyAgent(saved, response({ status: "question", message: "Which screen?", question: "Which screen?" }));
    expect(next.stage).toBe("request");
    expect(next.agent?.question).toBe("Which screen?");
    expect(next.agent?.message).toBeUndefined();
  });
});
