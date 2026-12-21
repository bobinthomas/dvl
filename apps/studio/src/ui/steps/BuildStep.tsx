import { useCallback, useEffect, useMemo, useState } from "react";
import { checkUsageTree, type UsageNode } from "@dvl/validator/browser";
import { checkSpecDraft } from "../../core/checks.js";
import { buildSpecPreviewHtml, buildTreePreviewHtml } from "../../core/preview.js";
import { printJsx } from "../../core/print-jsx.js";
import { afterCreate, afterVerify, gapQueue, verifyQueue, type QueueItem } from "../../core/queues.js";
import type { Attempt } from "../../core/types.js";
import type { StepProps } from "../App.js";
import { PreviewFrame } from "../PreviewFrame.js";
import { StepShell } from "../StepShell.js";
import { useStep } from "../useStep.js";
import { Code, ErrorBox, JsonEditor, Working, useAutoStart } from "./common.js";

export function VerifyStep(props: StepProps) {
  const items = verifyQueue(props.saved.session);
  const item = items[props.saved.cursor];
  const { update } = props;
  useEffect(() => {
    if (!item) update((s) => ({ ...s, stage: afterVerify(s.session), pending: undefined }));
  }, [item, update]);
  if (!item) return null;
  return <VerifyNeed key={item.need.id} {...props} item={item} last={props.saved.cursor === items.length - 1} />;
}

export function CreateStep(props: StepProps) {
  const items = gapQueue(props.saved.session);
  const item = items[props.saved.createCursor];
  const { update } = props;
  useEffect(() => {
    if (!item) update((s) => ({ ...s, stage: afterCreate(s.session), pending: undefined }));
  }, [item, update]);
  if (!item) return null;
  return <ProposeNeed key={item.need.id} {...props} item={item} last={props.saved.createCursor === items.length - 1} index={props.saved.createCursor} total={items.length} />;
}

type NeedProps = StepProps & { item: QueueItem; last: boolean };

function advanceVerify(last: boolean) {
  return (s: StepProps["saved"]): StepProps["saved"] =>
    ({ ...s, pending: undefined, cursor: s.cursor + 1, stage: last ? afterVerify(s.session) : s.stage });
}

function advanceCreate(last: boolean) {
  return (s: StepProps["saved"]): StepProps["saved"] =>
    ({ ...s, pending: undefined, createCursor: s.createCursor + 1, stage: last ? afterCreate(s.session) : s.stage });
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
          (s) => advanceVerify(last)({ ...s, session: { ...s.session, trees: { ...s.session.trees, [need.id]: tree } } })
        )
      }
      onReject={async (note) => {
        decide({ step: "verify", needId: need.id, action: "reject", note, summary: `Sent "${need.title}" back` });
        setText(undefined);
        await call.run({ need, match }, note);
      }}
      proposal={
        <>
          <PreviewFrame title={`Preview of ${need.title}`} html={buildTreePreviewHtml(tree, contract.tokens)} />
          {text !== undefined ? <JsonEditor label="Element tree (checked as you type)" value={text} onChange={setText} /> : <Code>{printJsx(tree)}</Code>}
          <CaughtByChecker attempts={call.result.attempts} />
        </>
      }
    />
  );
}

function ProposeNeed({ saved, contract, update, decide, onUsage, onAuth, item, last, index, total }: NeedProps & { index: number; total: number }) {
  const { need } = item;
  const call = useStep<unknown>("propose", `propose:${need.id}`, saved, update, onUsage, onAuth);
  const start = useCallback(() => void call.run({ need }), [call, need]);
  useAutoStart(!call.result && !call.busy && !call.error, start);
  const [text, setText] = useState<string>();
  const edited = useMemo(() => (text === undefined ? undefined : checkSpecDraft(text, contract)), [text, contract]);

  if (call.busy) return <Working what={`Creating a new component for "${need.title}" and checking its spec…`} />;
  if (!call.result) return <ErrorBox message={call.error ?? "No proposal yet."} onRetry={start} />;

  const spec = (edited?.proposal ?? call.result.proposal) as Record<string, any>;
  const findings = edited?.findings ?? call.result.findings;

  return (
    <StepShell
      title={`Review new component ${index + 1} of ${total}: ${need.title}`}
      intro="The design system has no component for this need, so the model created a spec. The checker ran the spec rules and rejected ids that already exist. Approve it to add the component and its Storybook story to the hand-off."
      findings={findings}
      attempts={call.result.attempts.length}
      usage={call.result.usage}
      editLabel={text === undefined ? "Edit spec" : "Editing…"}
      onEdit={() => setText(JSON.stringify(call.result!.proposal, null, 2))}
      onApprove={() =>
        decide(
          { step: "propose", needId: need.id, action: text === undefined ? "approve" : "edit", summary: `New component ${spec?.name ?? "?"} (${spec?.id ?? "?"}) for "${need.title}"` },
          (s) => advanceCreate(last)({ ...s, session: { ...s.session, specs: { ...s.session.specs, [need.id]: spec } } })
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
            <PreviewFrame title={`Specimen preview for ${String(spec?.name ?? need.title)}`} html={buildSpecPreviewHtml(spec ?? {}, contract.tokens)} height={190} />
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
  const last = attempts[attempts.length - 1];
  const clean = !last.findings.some((f) => f.severity === "error");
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
      {clean ? (
        <span className="good small">Attempt {attempts.length}: all checks pass</span>
      ) : (
        <span className="gate-note">Attempt {attempts.length} still has errors; fix them below.</span>
      )}
    </div>
  );
}
