import { gapQueue, verifyQueue } from "../core/queues.js";
import type { AgentResponse } from "../core/types.js";
import type { Saved } from "./session-store.js";

/**
 * Applies an agent run to the Studio: the approved-by-check results go into
 * the session, the trace is kept, and the person lands on the step where
 * their decision is needed next.
 */
export function applyAgent(saved: Saved, res: AgentResponse): Saved {
  const session = {
    ...saved.session,
    needs: res.session.needs,
    matches: res.session.matches,
    trees: res.session.trees,
    log: [...saved.session.log, ...res.decisions],
    calls: res.calls,
  };
  const base: Saved = {
    ...saved,
    session,
    pending: undefined,
    agent: {
      trace: [...(saved.agent?.trace ?? []), ...res.trace],
      answers: saved.agent?.answers ?? [],
      ...(res.status === "question" && res.question ? { question: res.question, message: undefined } : { message: res.message }),
    },
  };

  switch (res.status) {
    case "review": {
      const key = res.pending?.key ?? "";
      const needId = key.startsWith("propose:") ? key.slice("propose:".length) : "";
      const index = gapQueue(session).findIndex((item) => item.need.id === needId);
      return {
        ...base,
        stage: "create",
        createCursor: Math.max(0, index),
        pending: res.pending ? { ...res.pending.result, key: res.pending.key } : undefined,
      };
    }
    case "design":
      return { ...base, stage: "design" };
    case "handoff":
      return { ...base, stage: "handoff" };
    case "blocked": {
      const p = res.pending;
      if (p?.key.startsWith("verify:")) {
        const needId = p.key.slice("verify:".length);
        const index = verifyQueue(session).findIndex((item) => item.need.id === needId);
        return { ...base, stage: "verify", cursor: Math.max(0, index), pending: { ...p.result, key: p.key } };
      }
      if (p?.key === "match") return { ...base, stage: "match", pending: { ...p.result, key: p.key } };
      return base;
    }
    default:
      return base;
  }
}
