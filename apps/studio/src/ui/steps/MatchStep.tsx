import { useCallback, useMemo, useState } from "react";
import { checkMatches } from "../../core/checks.js";
import type { MatchOutcome } from "../../core/types.js";
import type { StepProps } from "../App.js";
import { StepShell } from "../StepShell.js";
import { useStep } from "../useStep.js";
import { gapQueue, verifyQueue } from "../../core/queues.js";
import { ErrorBox, Working, useAutoStart } from "./common.js";

const KIND_LABEL = { reuse: "Reuse", compose: "Compose", gap: "Missing: new component" } as const;

/** Where the scan goes next: verify the reuse and compose needs first, then the new components. */
function nextStage(session: StepProps["saved"]["session"]): "verify" | "create" | "handoff" {
  if (verifyQueue(session).length > 0) return "verify";
  if (gapQueue(session).length > 0) return "create";
  return "handoff";
}

export function MatchStep({ saved, contract, update, decide, onUsage, onAuth }: StepProps) {
  const { needs } = saved.session;
  const call = useStep<MatchOutcome[]>("match", "match", saved, update, onUsage, onAuth);
  const [edited, setEdited] = useState<MatchOutcome[]>();
  const start = useCallback(() => void call.run({ needs }), [call, needs]);
  useAutoStart(!call.result && !call.busy && !call.error, start);

  const matches = edited ?? call.result?.proposal ?? [];
  const findings = useMemo(() => (edited ? checkMatches(edited, contract.specs) : call.result?.findings ?? []), [edited, call.result, contract.specs]);

  if (call.busy) return <Working what="Scanning the design system and matching each need…" />;
  if (!call.result) return <ErrorBox message={call.error ?? "No matches yet."} onRetry={start} />;

  const gaps = matches.filter((m) => m.kind === "gap");
  const missingTitles = gaps.map((m) => needs.find((n) => n.id === m.needId)?.title ?? m.needId);
  const nextSession = { ...saved.session, matches: Object.fromEntries(matches.map((m) => [m.needId, m])) };
  const approve = () =>
    decide(
      {
        step: "match",
        action: edited ? "edit" : "approve",
        summary: matches.map((m) => `${needs.find((n) => n.id === m.needId)?.title ?? m.needId}: ${m.kind}${m.components.length ? ` (${m.components.join(", ")})` : ""}`).join("; ") + (gaps.length > 0 ? `. Ask the model to create ${gaps.length} new component${gaps.length === 1 ? "" : "s"}` : ""),
      },
      (s) => ({ ...s, stage: nextStage(nextSession), cursor: 0, createCursor: 0, pending: undefined, session: nextSession })
    );

  const reject = async (note: string) => {
    decide({ step: "match", action: "reject", note, summary: "Sent the matches back" });
    setEdited(undefined);
    await call.run({ needs }, note);
  };

  const set = (i: number, patch: Partial<MatchOutcome>) => setEdited(matches.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const names = contract.specs.map((s) => s.name);
  const next = nextStage(nextSession);
  const createLabel = `${gaps.length} missing component${gaps.length === 1 ? "" : "s"}`;
  const approveLabel = {
    verify: gaps.length > 0 ? `Verify ${matches.length - gaps.length}, then create ${createLabel}` : "Continue to verify",
    create: `Create ${createLabel}`,
    handoff: "Continue to Storybook",
  }[next];

  return (
    <StepShell
      title="Scan"
      intro="Each need is matched to the design system. The checker confirms every component exists. Needs with no component are listed as missing, so you can ask for them to be created."
      findings={findings}
      attempts={call.result.attempts.length}
      usage={call.result.usage}
      editLabel={edited ? "Editing…" : "Override"}
      approveLabel={approveLabel}
      onEdit={() => setEdited(matches)}
      onApprove={approve}
      onReject={reject}
      proposal={
        <>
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
                      <select id={`match-kind-${m.needId}`} name={`matchKind-${m.needId}`} aria-label="Decision" value={m.kind} onChange={(e) => set(i, { kind: e.target.value as MatchOutcome["kind"], components: e.target.value === "gap" ? [] : m.components })}>
                        {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                      </select>
                    ) : (
                      <span className={`kind ${m.kind}`}>{KIND_LABEL[m.kind]}</span>
                    )}
                  </td>
                  <td>
                    {edited && m.kind !== "gap" ? (
                      <input id={`match-comp-${m.needId}`} name={`matchComp-${m.needId}`} aria-label="Components" list="component-names" value={m.components.join(", ")} onChange={(e) => set(i, { components: e.target.value.split(",").map((c) => c.trim()).filter(Boolean) })} />
                    ) : (
                      m.components.map((c) => <code key={c} className="comp">{c}</code>)
                    )}
                  </td>
                  <td className="muted small">{m.rationale}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="component-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
          <MissingComponents titles={missingTitles} />
        </>
      }
    />
  );
}

/** The missing components, and what happens next: the model creates each one, then you review it. */
function MissingComponents({ titles }: { titles: string[] }) {
  return (
    <div className="missing">
      <div className="panel-label">Missing components ({titles.length})</div>
      {titles.length === 0 ? (
        <p className="muted small">The design system covers every need. Nothing new is needed.</p>
      ) : (
        <>
          <p className="muted small">
            The design system has no component for {titles.length === 1 ? "this need" : "these needs"}. Approve to ask the model to create {titles.length === 1 ? "it" : "them"}.
            The checker runs the spec rules on every draft, and you review each one before it goes to Storybook.
          </p>
          <ul className="missing-list">
            {titles.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}
