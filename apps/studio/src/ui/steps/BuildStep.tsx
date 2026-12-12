import { useCallback, useEffect, useMemo, useState } from "react";
import { checkUsageTree, type UsageNode } from "@dvl/validator";
import { checkSpecDraft } from "../../core/checks.js";
import { printJsx } from "../../core/print-jsx.js";
import type { Attempt, MatchOutcome, Need, Session } from "../../core/types.js";
import type { StepProps } from "../App.js";
import { StepShell } from "../StepShell.js";
import { useStep } from "../useStep.js";
import { Code, ErrorBox, JsonEditor, Working, useAutoStart } from "./common.js";

export interface QueueItem {
  need: Need;
  match: MatchOutcome;
}

/** Needs in breakdown order; each one is verified (reuse, compose) or proposed (gap). */
export function buildQueue(session: Session): QueueItem[] {
  return session.needs.filter((n) => session.matches[n.id]).map((n) => ({ need: n, match: session.matches[n.id] }));
}

export function BuildStep(props: StepProps) {
  const queue = buildQueue(props.saved.session);
  const item = queue[props.saved.cursor];
  const { update } = props;
  useEffect(() => {
    if (!item) update((s) => ({ ...s, stage: "handoff", pending: undefined }));
  }, [item, update]);
  if (!item) return null;
  return item.match.kind === "gap" ? <ProposeNeed key={item.need.id} {...props} item={item} last={props.saved.cursor === queue.length - 1} /> : <VerifyNeed key={item.need.id} {...props} item={item} last={props.saved.cursor === queue.length - 1} />;
}

type NeedProps = StepProps & { item: QueueItem; last: boolean };

function advance(last: boolean) {
  return (s: StepProps["saved"]) => ({ ...s, pending: undefined, cursor: s.cursor + 1, stage: last ? ("handoff" as const) : s.stage });
}

function VerifyNeed({ saved, contract, update, decide, onUsage, onAuth, item, last }: NeedProps) {
  const { need, match } = item;
  const call = useStep<UsageNode>("verify", `verify:${need.id}`, saved, update, onUsage, onAuth);
  const start = useCallback(() => void call.run({ need, match }), [call, need, match]);
  useAutoStart(!call.result && !call.busy && !call.error, start);
  const [text, setText] = useState<string>();

  const edited = useMemo(() => {
    if (text === undefined) return undefined;
    try {
      const tree = JSON.parse(text) as UsageNode;
      return { tree, findings: checkUsageTree(contract.specs, tree, need.title) };
    } catch (err) {
      return { tree: undefined, findings: [{ rule: "JSON", severity: "error" as const, file: need.title, pointer: "/", message: `Not valid JSON: ${(err as Error).message}`, fix: "fix the JSON" }] };
    }
  }, [text, contract.specs, need.title]);

  if (call.busy) return <Working what={`Building "${need.title}" from ${match.components.join(", ")} and checking it…`} />;
  if (!call.result) return <ErrorBox message={call.error ?? "No proposal yet."} onRetry={start} />;

  const tree = edited?.tree ?? call.result.proposal;
  const findings = edited?.findings ?? call.result.findings;

  return (
    <StepShell
      title={`Verify: ${need.title}`}
      intro={`${match.kind === "reuse" ? "Reuse" : "Compose"} ${match.components.join(", ")}. The checker applies the code rules to every element; the JSX below is printed from the approved tree, not written by the model.`}
      findings={findings}
      attempts={call.result.attempts.length}
      usage={call.result.usage}
      editLabel={text === undefined ? "Edit tree" : "Editing…"}
      onEdit={() => setText(JSON.stringify(call.result!.proposal, null, 2))}
      onApprove={() =>
        decide(
          { step: "verify", needId: need.id, action: text === undefined ? "approve" : "edit", summary: `${match.components.join(", ")} for "${need.title}"${call.result!.attempts.length > 1 ? ` after ${call.result!.attempts.length} attempts` : ""}` },
          (s) => advance(last)({ ...s, session: { ...s.session, trees: { ...s.session.trees, [need.id]: tree } } })
        )
      }
      onReject={async (note) => {
        decide({ step: "verify", needId: need.id, action: "reject", note, summary: `Sent "${need.title}" back` });
        setText(undefined);
        await call.run({ need, match }, note);
      }}
      proposal={
        <>
          {text !== undefined ? <JsonEditor label="Element tree (checked as you type)" value={text} onChange={setText} /> : <Code>{printJsx(tree)}</Code>}
          <CaughtByChecker attempts={call.result.attempts} />
        </>
      }
    />
  );
}

function ProposeNeed({ saved, contract, update, decide, onUsage, onAuth, item, last }: NeedProps) {
  const { need } = item;
  const call = useStep<unknown>("propose", `propose:${need.id}`, saved, update, onUsage, onAuth);
  const start = useCallback(() => void call.run({ need }), [call, need]);
  useAutoStart(!call.result && !call.busy && !call.error, start);
  const [text, setText] = useState<string>();
  const edited = useMemo(() => (text === undefined ? undefined : checkSpecDraft(text, contract)), [text, contract]);

  if (call.busy) return <Working what={`Drafting a new component for "${need.title}" and validating it…`} />;
  if (!call.result) return <ErrorBox message={call.error ?? "No proposal yet."} onRetry={start} />;

  const spec = (edited?.proposal ?? call.result.proposal) as Record<string, any>;
  const findings = edited?.findings ?? call.result.findings;

  return (
    <StepShell
      title={`Propose: ${need.title}`}
      intro="Nothing in the design system covers this need, so the model drafted a new component spec. The checker runs the spec rules and rejects ids that already exist."
      findings={findings}
      attempts={call.result.attempts.length}
      usage={call.result.usage}
      editLabel={text === undefined ? "Edit spec" : "Editing…"}
      onEdit={() => setText(JSON.stringify(call.result!.proposal, null, 2))}
      onApprove={() =>
        decide(
          { step: "propose", needId: need.id, action: text === undefined ? "approve" : "edit", summary: `New component ${spec?.name ?? "?"} (${spec?.id ?? "?"}) for "${need.title}"` },
          (s) => advance(last)({ ...s, session: { ...s.session, specs: { ...s.session.specs, [need.id]: spec } } })
        )
      }
      onReject={async (note) => {
        decide({ step: "propose", needId: need.id, action: "reject", note, summary: `Sent the ${spec?.name ?? "new"} spec back` });
        setText(undefined);
        await call.run({ need }, note);
      }}
      proposal={
        text !== undefined ? (
          <JsonEditor label="Spec JSON (validated as you type)" value={text} onChange={setText} />
        ) : (
          <>
            <SpecSummary spec={spec} />
            <CaughtByChecker attempts={call.result.attempts} />
          </>
        )
      }
    />
  );
}

function SpecSummary({ spec }: { spec: Record<string, any> }) {
  if (!spec || typeof spec !== "object") return <Code>{String(spec)}</Code>;
  const props = Array.isArray(spec.props) ? spec.props : [];
  return (
    <div className="spec-summary">
      <h3>
        {spec.name} <code>{spec.id}</code>
      </h3>
      <p>{spec.description}</p>
      {spec.guidance?.use && <p className="muted small">Use: {spec.guidance.use}</p>}
      <table>
        <thead><tr><th>Prop</th><th>Type</th><th>Values</th></tr></thead>
        <tbody>
          {props.map((p: any) => (
            <tr key={p.name}><td><code>{p.name}</code>{p.required ? " *" : ""}</td><td>{p.type}</td><td>{(p.values ?? []).join(", ")}</td></tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>Full spec JSON</summary>
        <Code>{JSON.stringify(spec, null, 2)}</Code>
      </details>
    </div>
  );
}

/** The retries the person never had to ask for: what the checker rejected, and that the model then fixed it. */
function CaughtByChecker({ attempts }: { attempts: Attempt<unknown>[] }) {
  const earlier = attempts.slice(0, -1).filter((a) => a.findings.some((f) => f.severity === "error"));
  if (earlier.length === 0) return null;
  return (
    <div className="caught">
      <div className="panel-label">Caught by the checker before you saw it</div>
      {earlier.map((a, i) => (
        <div key={i} className="caught-attempt">
          <span className="muted small">Attempt {i + 1}, sent back to the model:</span>
          <ul>
            {a.findings.filter((f) => f.severity === "error").map((f, j) => (
              <li key={j}><code>{f.rule}</code> {f.message}</li>
            ))}
          </ul>
        </div>
      ))}
      <span className="good small">Attempt {attempts.length}: all checks pass</span>
    </div>
  );
}
