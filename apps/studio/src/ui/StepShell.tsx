import { useId, useState, type ReactNode } from "react";
import type { Usage, ValidationIssue } from "../core/types.js";
import { RefereePanel } from "./RefereePanel.js";

export interface StepShellProps {
  title: string;
  /** One line on what the model was asked to do. */
  intro?: ReactNode;
  proposal: ReactNode;
  findings: ValidationIssue[];
  attempts: number;
  usage?: Usage;
  onApprove: () => void;
  /** Overrides the Approve label, e.g. when the next step is creating a component. */
  approveLabel?: string;
  onEdit: () => void;
  onReject: (note: string) => void;
  /** Hidden when the step has nothing to edit by hand. */
  editLabel?: string | null;
  busy?: boolean;
}

/**
 * Every step looks the same: the model's proposal on the left, the checker's findings
 * on the right, and the person's three choices underneath. Approve stays
 * disabled while any error remains: that is the gate.
 */
export function StepShell(props: StepShellProps) {
  const errors = props.findings.filter((f) => f.severity === "error").length;
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const noteId = useId();

  return (
    <section className="step">
      <header className="step-head">
        <h2>{props.title}</h2>
        {props.intro && <p className="step-intro">{props.intro}</p>}
      </header>
      <div className="step-body">
        <div className="panel proposal">
          <div className="panel-label">
            Model proposal
            {props.attempts > 1 && <span className="chip">{props.attempts} attempts</span>}
            {props.usage && <span className="chip muted">{props.usage.inputTokens.toLocaleString()} in / {props.usage.outputTokens.toLocaleString()} out tokens</span>}
          </div>
          {props.proposal}
        </div>
        <RefereePanel findings={props.findings} />
      </div>
      <footer className="step-actions">
        {rejecting ? (
          <div className="reject-box">
            <label htmlFor={noteId}>What should change?</label>
            <textarea id={noteId} name="rejectNote" value={note} onChange={(e) => setNote(e.target.value)} rows={2} autoFocus />
            <div className="row">
              <button className="btn" onClick={() => setRejecting(false)}>Cancel</button>
              <button className="btn primary" disabled={!note.trim() || props.busy} onClick={() => props.onReject(note.trim())}>
                Send back to the model
              </button>
            </div>
          </div>
        ) : (
          <div className="row">
            <button className="btn primary" disabled={errors > 0 || props.busy} onClick={props.onApprove}>
              {props.approveLabel ?? "Approve"}
            </button>
            {props.editLabel !== null && (
              <button className="btn" disabled={props.busy} onClick={props.onEdit}>
                {props.editLabel ?? "Edit"}
              </button>
            )}
            <button className="btn" disabled={props.busy} onClick={() => setRejecting(true)}>
              Reject
            </button>
            {errors > 0 && <span className="gate-note">{errors} error{errors === 1 ? "" : "s"} to fix before approving</span>}
          </div>
        )}
      </footer>
    </section>
  );
}
