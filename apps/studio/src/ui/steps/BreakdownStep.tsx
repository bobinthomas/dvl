import { useState } from "react";
import type { Need } from "../../core/types.js";
import type { StepProps } from "../App.js";
import { StepShell } from "../StepShell.js";
import { useStep } from "../useStep.js";
import { ErrorBox, Working } from "./common.js";

const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

export function BreakdownStep({ saved, update, decide, onUsage, onAuth }: StepProps) {
  const call = useStep<Need[]>("breakdown", "breakdown", saved, update, onUsage, onAuth);
  const [edited, setEdited] = useState<Need[]>();
  const needs = edited ?? call.result?.proposal ?? [];

  const approve = () =>
    decide(
      { step: "breakdown", action: edited ? "edit" : "approve", summary: `Approved ${needs.length} needs${edited ? " after editing" : ""}: ${needs.map((n) => n.title).join(", ")}` },
      (s) => ({ ...s, stage: "match", pending: undefined, session: { ...s.session, needs } })
    );

  const reject = async (note: string) => {
    decide({ step: "breakdown", action: "reject", note, summary: "Sent the breakdown back" });
    setEdited(undefined);
    await call.run({ request: saved.session.request }, note);
  };

  const set = (i: number, patch: Partial<Need>) => setEdited(needs.map((n, j) => (j === i ? { ...n, ...patch } : n)));

  if (call.busy) return <Working what="The model is revising the breakdown…" />;
  if (!call.result) return <ErrorBox message={call.error ?? "No breakdown yet."} onRetry={() => call.run({ request: saved.session.request })} />;

  return (
    <StepShell
      title="Breakdown"
      intro="The pieces of UI this request needs. Rename, merge, remove or add needs before matching."
      findings={[]}
      attempts={call.result.attempts.length}
      usage={call.result.usage}
      editLabel={edited ? "Editing…" : "Edit"}
      onEdit={() => setEdited(needs)}
      onApprove={approve}
      onReject={reject}
      busy={call.busy}
      proposal={
        <ol className="needs">
          {needs.map((n, i) =>
            edited ? (
              <li key={n.id} className="need editing">
                <input id={`need-title-${n.id}`} name={`needTitle-${n.id}`} aria-label="Need title" value={n.title} onChange={(e) => set(i, { title: e.target.value })} />
                <textarea id={`need-desc-${n.id}`} name={`needDesc-${n.id}`} aria-label="Description" rows={2} value={n.description} onChange={(e) => set(i, { description: e.target.value })} />
                <textarea id={`need-content-${n.id}`} name={`needContent-${n.id}`} aria-label="Content, one per line" rows={2} value={n.content.join("\n")} onChange={(e) => set(i, { content: lines(e.target.value) })} />
                <button className="btn small" onClick={() => setEdited(needs.filter((_, j) => j !== i))}>Remove</button>
              </li>
            ) : (
              <li key={n.id} className="need">
                <strong>{n.title}</strong>
                <p>{n.description}</p>
                {n.content.length > 0 && <p className="muted small">Shows: {n.content.join(" · ")}</p>}
                {n.behaviours.length > 0 && <p className="muted small">Does: {n.behaviours.join(" · ")}</p>}
              </li>
            )
          )}
          {edited && (
            <li>
              <button className="btn small" onClick={() => setEdited([...needs, { id: `need-${needs.length + 1}`, title: "New need", description: "", content: [], behaviours: [] }])}>
                Add a need
              </button>
            </li>
          )}
        </ol>
      }
    />
  );
}
