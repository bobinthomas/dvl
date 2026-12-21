import { useState } from "react";
import { PRODUCT_NAME } from "@dvl/core/brand";
import { designApproved } from "../../core/design.js";
import { designQueue, designsPending } from "../../core/queues.js";
import type { DesignCheck, DesignRecord } from "../../core/types.js";
import type { DesignApproval } from "../../core/design.js";
import { ApiError, AuthError, api } from "../api.js";
import type { StepProps } from "../App.js";
import { isReplay } from "../replay.js";
import { getSettings } from "../settings.js";
import { ErrorBox, Working } from "./common.js";

interface FigmaResponse {
  fileKey: string;
  commentId?: string;
  brief?: string;
  approval?: DesignApproval;
  check?: DesignCheck;
}

/**
 * The designer stage. A new spec is checked, but nobody has drawn it.
 * The Studio posts it as a comment on the design system's Figma file, reads
 * the designer's reply, and checks the file for the component. The hand-off
 * stays closed until both are there.
 */
export function DesignStep({ saved, contract, update, decide, onAuth }: StepProps) {
  const settings = getSettings();
  const fileKey = settings?.figmaFile?.trim() ?? "";
  const items = designQueue(saved.session);
  const waiting = designsPending(saved.session);
  const designs = saved.session.designs;
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const canCall = !isReplay() && Boolean(settings?.figmaToken) && fileKey !== "";

  const call = async (action: "send" | "read", needId: string, spec: unknown) => {
    setBusy(needId);
    setError(undefined);
    try {
      const record = designs[needId];
      const res = await api<FigmaResponse>("figma", {
        action,
        spec,
        fileKey: record?.fileKey || fileKey,
        commentId: record?.commentId,
        ...(action === "read" ? { tokens: contract.tokens } : {}),
      });
      const wasApproved = designApproved(record);
      update((s) => {
        const prev = s.session.designs[needId] ?? { fileKey: res.fileKey, commentId: "", sentAt: "" };
        const next: DesignRecord =
          action === "send"
            ? { ...prev, fileKey: res.fileKey, commentId: res.commentId ?? "", brief: res.brief, sentAt: new Date().toISOString() }
            : {
                ...prev,
                fileKey: res.fileKey,
                check: res.check,
                ...(res.approval
                  ? { approvedBy: res.approval.approvedBy, approvedAt: res.approval.approvedAt, approvalNote: res.approval.note }
                  : {}),
              };
        return { ...s, session: { ...s.session, designs: { ...s.session.designs, [needId]: next } } };
      });
      if (action === "read" && res.approval && res.check?.ok && !wasApproved) {
        const name = (spec as { name?: string })?.name ?? needId;
        decide({ step: "design", needId, action: "approve", summary: `Design for ${name} approved by ${res.approval.approvedBy} in Figma` });
      }
    } catch (err) {
      if (err instanceof AuthError) onAuth(err.message);
      setError(err instanceof ApiError || err instanceof AuthError ? err.message : String(err));
    } finally {
      setBusy(undefined);
    }
  };

  /** A recorded session has no Figma calls, so the replay needs a way past this stage. */
  const skip = (needId: string) => {
    update((s) => ({
      ...s,
      session: {
        ...s.session,
        designs: {
          ...s.session.designs,
          [needId]: {
            fileKey: "replay",
            commentId: "replay",
            sentAt: "",
            approvedBy: "the recorded session",
            approvedAt: "",
            check: { ok: true, matched: [], missing: [], issues: [] },
          },
        },
      },
    }));
  };

  return (
    <section className="step">
      <header className="step-head">
        <h2>Design in Figma</h2>
        <p className="step-intro">
          The new specs passed {PRODUCT_NAME}, but no one has drawn them. Send each one to a designer as a comment on the design system's Figma file.
          The Studio reads the reply and checks the file for the component. The Storybook hand-off stays closed until every design comes back approved and matches its spec.
        </p>
      </header>

      {!isReplay() && !canCall && (
        <p className="muted small">Add a Figma token and the Figma file URL in Settings to send the spec to a designer.</p>
      )}
      {isReplay() && <p className="muted small">A recorded session has no Figma calls. Skip this stage to keep watching.</p>}
      {error && <ErrorBox message={error} />}
      {busy && <Working what="Talking to Figma…" />}

      {items.length === 0 && <p className="muted">No new components need a design.</p>}

      {items.map(({ need }) => {
        const spec = saved.session.specs[need.id] as { id?: string; name?: string } | undefined;
        const record = designs[need.id];
        const approved = designApproved(record);
        const state = approved ? "approved" : record?.commentId ? "sent" : "not sent";
        return (
          <div className="panel" key={need.id}>
            <div className="panel-label">
              New component: {spec?.name ?? need.title}
              <span className={`chip ${approved ? "good" : record?.commentId ? "muted" : "bad"}`}>{state}</span>
            </div>
            <p>{need.description}</p>
            <p className="muted small">
              <code>{spec?.id}</code>
              {record?.commentId ? ` · Figma comment ${record.commentId}` : " · no Figma comment yet"}
            </p>
            <div className="row">
              <button className="btn" disabled={busy === need.id || !canCall} onClick={() => void call("send", need.id, spec)}>
                {record?.commentId ? "Send again" : "Send to Figma"}
              </button>
              <button
                className="btn"
                disabled={busy === need.id || !canCall || !record?.commentId}
                onClick={() => void call("read", need.id, spec)}
              >
                Read the reply and check
              </button>
              {isReplay() && !record && <button className="btn" onClick={() => skip(need.id)}>Skip in replay</button>}
            </div>

            {record?.approvedBy && (
              <p className="all-clear small">
                Approved by {record.approvedBy} in Figma{record.approvalNote ? `: “${record.approvalNote}”` : ""}
              </p>
            )}
            {record?.check && (
              <div className="small">
                <p className={record.check.ok ? "all-clear" : "gate-note"}>
                  {record.check.ok ? "The Figma file has this component, bound to shared variables." : "The Figma file does not match the spec yet."}
                </p>
                {record.check.issues.length > 0 && (
                  <ul className="missing-list">
                    {record.check.issues.map((issue, i) => <li key={i}>{issue}</li>)}
                  </ul>
                )}
                {record.check.missing.length > 0 && (
                  <p className="muted">Variant properties not found in Figma: {record.check.missing.join(", ")}</p>
                )}
                {record.check.matched.length > 0 && (
                  <p className="muted">Variant properties found: {record.check.matched.join(", ")}</p>
                )}
                {record.check.thumbnailUrl && record.check.thumbnailUrl.startsWith("https://") && (
                  <figure className="figma-thumb">
                    <img src={record.check.thumbnailUrl} alt={`Figma thumbnail of ${spec?.name ?? need.title}`} />
                    {record.check.nodeId && <figcaption className="muted small">Node {record.check.nodeId}</figcaption>}
                  </figure>
                )}
                {(record.check.matchedTokens?.length ?? 0) > 0 && (
                  <div className="token-diff">
                    <span className="muted">Tokens matched ({record.check.matchedTokens!.length}):</span>
                    <ul className="token-list good">
                      {record.check.matchedTokens!.map((t) => (
                        <li key={`${t.token}:${t.figmaName}`}><code>{t.token}</code> ← {t.figmaName}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {(record.check.unmatchedTokens?.length ?? 0) > 0 && (
                  <div className="token-diff">
                    <span className="gate-note">Unmatched Figma variables ({record.check.unmatchedTokens!.length}):</span>
                    <ul className="token-list">
                      {record.check.unmatchedTokens!.map((name) => (
                        <li key={name}><code>{name}</code></li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {record?.brief && (
              <details>
                <summary>What was sent to the designer</summary>
                <pre className="code wrap">{record.brief}</pre>
              </details>
            )}
          </div>
        );
      })}

      <footer className="step-actions">
        <div className="row">
          <button
            className="btn primary"
            disabled={waiting.length > 0}
            onClick={() => update((s) => ({ ...s, stage: "handoff", pending: undefined }))}
          >
            Continue to Storybook
          </button>
          {waiting.length > 0 && (
            <span className="gate-note">
              {waiting.length} design{waiting.length === 1 ? "" : "s"} still waiting for Figma
            </span>
          )}
        </div>
      </footer>
    </section>
  );
}
