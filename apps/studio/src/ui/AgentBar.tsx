import { useState } from "react";
import { PRODUCT_NAME } from "@dvl/core/brand";
import type { AgentAnswer, AgentTraceEntry } from "../core/types.js";
import { ApiError, AuthError, streamAgent } from "./api.js";
import { applyAgent } from "./agent-apply.js";
import type { StepProps } from "./App.js";
import { ErrorBox, Working } from "./steps/common.js";

const TOOL_LABEL = { breakdown: "Breakdown", match: "Scan", verify: "Verify", propose: "New spec", ask: "Question", stop: "Stop" } as const;

/**
 * The agent picks the next tool itself, one tool per turn, and the checker
 * accepts or rejects each pick. It stops at Review new, the Figma design and
 * the Storybook hand-off, and asks one question when the request is unclear.
 */
export function AgentBar({ saved, update, onUsage, onAuth }: StepProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [answer, setAnswer] = useState("");
  const [liveTrace, setLiveTrace] = useState<AgentTraceEntry[]>([]);
  const trace = saved.agent?.trace ?? [];
  const visibleTrace = busy && liveTrace.length > 0 ? [...trace, ...liveTrace] : trace;
  const question = saved.agent?.question;
  const canRun = !busy && !question && saved.session.request.trim().length > 0;

  const run = async (given?: AgentAnswer) => {
    if (!canRun && !given) return;
    setBusy(true);
    setError(undefined);
    setLiveTrace([]);
    try {
      const answers = [...(saved.agent?.answers ?? []), ...(given ? [given] : [])];
      const res = await streamAgent({ session: saved.session, answers, calls: saved.session.calls }, (event) => {
        if (event.type === "trace") {
          setLiveTrace((prev) => [...prev, event.entry]);
        }
      });
      onUsage(res.usage);
      update((s) => {
        const next = applyAgent(s, res);
        return given && next.agent
          ? { ...next, agent: { ...next.agent, answers: [...(next.agent.answers ?? []), given] } }
          : next;
      });
      setAnswer("");
    } catch (err) {
      if (err instanceof AuthError) onAuth(err.message);
      setError(err instanceof ApiError || err instanceof AuthError ? err.message : String(err));
    } finally {
      setLiveTrace([]);
      setBusy(false);
    }
  };

  return (
    <section className="agent" aria-label="Agent">
      <div className="row agent-row">
        <button className="btn primary" disabled={!canRun} onClick={() => void run()}>
          {trace.length > 0 ? "Continue with agent" : "Run agent"}
        </button>
        <span className="muted small">
          The agent picks the next step and {PRODUCT_NAME} checks it. It stops at Review new, Design in Figma and Storybook. It asks when the request is unclear.
        </span>
      </div>

      {question && (
        <div className="agent-question">
          <p><strong>The agent asks:</strong> {question}</p>
          <div className="row">
            <input
              id="agent-answer"
              name="agent-answer"
              aria-label="Your answer"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Type your answer"
              onKeyDown={(e) => {
                if (e.key === "Enter" && answer.trim() && !busy) void run({ question, answer: answer.trim() });
              }}
            />
            <button className="btn primary" disabled={busy || !answer.trim()} onClick={() => void run({ question, answer: answer.trim() })}>
              Send answer
            </button>
            <button className="btn small" disabled={busy} onClick={() => update((s) => (s.agent ? { ...s, agent: { ...s.agent, question: undefined } } : s))}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {saved.agent?.message && !question && <p className="agent-message">{saved.agent.message}</p>}
      {busy && (
        <Working
          what={
            liveTrace.length > 0
              ? `Running: ${liveTrace.map((t) => TOOL_LABEL[t.tool]).join(" → ")}…`
              : "The agent is picking the next step and running it…"
          }
        />
      )}
      {error && <ErrorBox message={error} />}

      {visibleTrace.length > 0 && (
        <details className="agent-trace" open={busy}>
          <summary>Agent trace ({visibleTrace.length})</summary>
          <ol>
            {visibleTrace.map((t, i) => (
              <li key={i} className={t.ok ? "" : "bad"}>
                <code>{TOOL_LABEL[t.tool]}</code>
                {t.needId && <span className="muted small"> {t.needId}</span>}
                <span className={t.ok ? "good small" : "gate-note small"}> {t.ok ? "check passed" : "check failed"}</span>
                <div>{t.summary}</div>
                {t.reason && t.tool !== "stop" && <div className="muted small">Why: {t.reason}</div>}
                {t.rejections?.map((r, j) => (
                  <div key={j} className="gate-note small">Pick rejected by the checker, sent back to the model: {r}</div>
                ))}
              </li>
            ))}
          </ol>
          {(saved.agent?.answers?.length ?? 0) > 0 && (
            <details>
              <summary>Answers you gave ({saved.agent!.answers.length})</summary>
              <ul>
                {saved.agent!.answers.map((a, i) => (
                  <li key={i}><strong>{a.question}</strong> → {a.answer}</li>
                ))}
              </ul>
            </details>
          )}
        </details>
      )}
    </section>
  );
}
