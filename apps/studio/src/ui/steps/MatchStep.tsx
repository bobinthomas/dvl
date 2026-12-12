import { useCallback, useMemo, useState } from "react";
import { checkMatches } from "../../core/checks.js";
import type { MatchOutcome } from "../../core/types.js";
import type { StepProps } from "../App.js";
import { StepShell } from "../StepShell.js";
import { useStep } from "../useStep.js";
import { ErrorBox, Working, useAutoStart } from "./common.js";

const KIND_LABEL = { reuse: "Reuse", compose: "Compose", gap: "Gap: new component" } as const;

export function MatchStep({ saved, contract, update, decide, onUsage, onAuth }: StepProps) {
  const { needs } = saved.session;
  const call = useStep<MatchOutcome[]>("match", "match", saved, update, onUsage, onAuth);
  const [edited, setEdited] = useState<MatchOutcome[]>();
  const start = useCallback(() => void call.run({ needs }), [call, needs]);
  useAutoStart(!call.result && !call.busy && !call.error, start);

  const matches = edited ?? call.result?.proposal ?? [];
  const findings = useMemo(() => (edited ? checkMatches(edited, contract.specs) : call.result?.findings ?? []), [edited, call.result, contract.specs]);

  if (call.busy) return <Working what="Searching the design system and matching each need…" />;
  if (!call.result) return <ErrorBox message={call.error ?? "No matches yet."} onRetry={start} />;

  const approve = () =>
    decide(
      {
        step: "match",
        action: edited ? "edit" : "approve",
        summary: matches.map((m) => `${needs.find((n) => n.id === m.needId)?.title ?? m.needId}: ${m.kind}${m.components.length ? ` (${m.components.join(", ")})` : ""}`).join("; "),
      },
      (s) => ({ ...s, stage: "build", cursor: 0, pending: undefined, session: { ...s.session, matches: Object.fromEntries(matches.map((m) => [m.needId, m])) } })
    );

  const reject = async (note: string) => {
    decide({ step: "match", action: "reject", note, summary: "Sent the matches back" });
    setEdited(undefined);
    await call.run({ needs }, note);
  };

  const set = (i: number, patch: Partial<MatchOutcome>) => setEdited(matches.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const names = contract.specs.map((s) => s.name);

  return (
    <StepShell
      title="Match"
      intro="For each need: reuse one component, compose several, or mark a gap for a new component. Candidates come from a deterministic search of the design system."
      findings={findings}
      attempts={call.result.attempts.length}
      usage={call.result.usage}
      editLabel={edited ? "Editing…" : "Override"}
      onEdit={() => setEdited(matches)}
      onApprove={approve}
      onReject={reject}
      proposal={
        <table className="matches">
          <thead>
            <tr><th>Need</th><th>Decision</th><th>Components</th><th>Why</th></tr>
          </thead>
          <tbody>
            {matches.map((m, i) => (
              <tr key={m.needId}>
                <td>{needs.find((n) => n.id === m.needId)?.title ?? m.needId}</td>
                <td>
                  {edited ? (
                    <select aria-label="Decision" value={m.kind} onChange={(e) => set(i, { kind: e.target.value as MatchOutcome["kind"], components: e.target.value === "gap" ? [] : m.components })}>
                      {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                  ) : (
                    <span className={`kind ${m.kind}`}>{KIND_LABEL[m.kind]}</span>
                  )}
                </td>
                <td>
                  {edited && m.kind !== "gap" ? (
                    <input aria-label="Components" list="component-names" value={m.components.join(", ")} onChange={(e) => set(i, { components: e.target.value.split(",").map((c) => c.trim()).filter(Boolean) })} />
                  ) : (
                    m.components.map((c) => <code key={c} className="comp">{c}</code>)
                  )}
                </td>
                <td className="muted small">{m.rationale}</td>
              </tr>
            ))}
          </tbody>
          <datalist id="component-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        </table>
      }
    />
  );
}
