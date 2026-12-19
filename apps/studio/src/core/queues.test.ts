import { describe, expect, it } from "vitest";
import { afterCreate, afterVerify, designQueue, designsPending } from "./queues.js";
import type { Session } from "./types.js";

const need = (id: string) => ({ id, title: id, description: "", content: [], behaviours: [] });

function session(over: Partial<Session> = {}): Session {
  return {
    id: "s1",
    title: "Booking card",
    request: "A booking card",
    needs: [need("n1"), need("n2")],
    matches: {
      n1: { needId: "n1", kind: "reuse", components: ["Button"], rationale: "" },
      n2: { needId: "n2", kind: "gap", components: [], rationale: "" },
    },
    trees: {},
    specs: {},
    designs: {},
    log: [],
    calls: 0,
    ...over,
  };
}

describe("where a stage goes next", () => {
  it("verify goes to the new components when there are gaps, else to the hand-off", () => {
    expect(afterVerify(session())).toBe("create");
    expect(afterVerify(session({ matches: { n1: { needId: "n1", kind: "reuse", components: ["Button"], rationale: "" } }, needs: [need("n1")] }))).toBe("handoff");
  });

  it("the new components go to the designer stage, unless nothing new was approved", () => {
    expect(afterCreate(session())).toBe("handoff");
    expect(afterCreate(session({ specs: { n2: { id: "date-chip" } } }))).toBe("design");
  });
});

describe("the design gate", () => {
  const approved = { fileKey: "K", commentId: "c1", sentAt: "", approvedBy: "dana", check: { ok: true, matched: [], missing: [], issues: [] } };

  it("only needs with a spec wait for a designer", () => {
    expect(designQueue(session()).map((i) => i.need.id)).toEqual([]);
    expect(designQueue(session({ specs: { n2: { id: "date-chip" } } })).map((i) => i.need.id)).toEqual(["n2"]);
  });

  it("a sent spec still waits; an approved and matching one does not", () => {
    const withSpec = { specs: { n2: { id: "date-chip" } } };
    expect(designsPending(session(withSpec)).map((n) => n.id)).toEqual(["n2"]);
    expect(designsPending(session({ ...withSpec, designs: { n2: { fileKey: "K", commentId: "c1", sentAt: "" } } }))).toHaveLength(1);
    expect(designsPending(session({ ...withSpec, designs: { n2: approved } }))).toEqual([]);
  });
});
