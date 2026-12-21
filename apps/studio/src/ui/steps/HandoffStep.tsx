import { useMemo, useState } from "react";
import { strToU8, zipSync } from "fflate";
import { buildSheet, slugify } from "../../core/build-sheet.js";
import { designsPending } from "../../core/queues.js";
import type { ValidationIssue } from "../../core/types.js";
import { ApiError, AuthError, api } from "../api.js";
import type { StepProps } from "../App.js";
import { RefereePanel } from "../RefereePanel.js";
import { isReplay } from "../replay.js";
import { getSettings } from "../settings.js";
import { Code, ErrorBox, Working } from "./common.js";

export function HandoffStep({ saved, contract, update, onAuth }: StepProps) {
  const sheet = useMemo(() => buildSheet(saved.session, contract), [saved.session, contract]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [findings, setFindings] = useState<ValidationIssue[]>([]);

  const download = () => {
    const zip = zipSync(Object.fromEntries(Object.entries(sheet.files).map(([path, text]) => [path, strToU8(text)])));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
    a.download = `${slugify(saved.session.title) || "studio"}.zip`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const openPr = async () => {
    setBusy(true);
    setError(undefined);
    setFindings([]);
    try {
      const { url } = await api<{ url: string }>("pr", { session: saved.session });
      update((s) => ({ ...s, prUrl: url }));
    } catch (err) {
      if (err instanceof AuthError) onAuth(err.message);
      if (err instanceof ApiError) setFindings(err.findings);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** The spec and story files that go with the build sheet. */
  const extraFiles = Object.keys(sheet.files).filter((f) => f !== "BUILD.md");
  const newComponents = Object.keys(saved.session.specs).length;
  const canOpenPr = isReplay() || Boolean(getSettings()?.githubToken);
  /** Nothing leaves the Studio until every new component has come back from Figma. */
  const waiting = designsPending(saved.session);

  return (
    <section className="step">
      <header className="step-head">
        <h2>Storybook hand-off</h2>
        <p className="step-intro">
          Everything approved, in one build sheet. {newComponents > 0 ? `${newComponents} new component${newComponents === 1 ? "" : "s"}, each with its spec and a Storybook story` : "No new components"}; the rest is reuse. Opening a pull request re-checks everything on the server first, then the design system's CI checks it again.
        </p>
      </header>
      <div className="row">
        <button className="btn" disabled={waiting.length > 0} onClick={download}>Download zip</button>
        {saved.prUrl ? (
          <a className="btn primary" href={saved.prUrl} target="_blank" rel="noreferrer">Open the pull request ↗</a>
        ) : (
          <button className="btn primary" disabled={busy || !canOpenPr || waiting.length > 0} onClick={openPr}>Open pull request</button>
        )}
      </div>
      {waiting.length > 0 && (
        <p className="gate-note">
          The design for {waiting.map((n) => n.title).join(", ")} has not come back from Figma. Finish the Design stage first.
        </p>
      )}
      {!canOpenPr && !saved.prUrl && <p className="muted small">Add a GitHub token in Settings to open the pull request from here, or download the zip and open it yourself.</p>}
      {busy && <Working what="Re-checking every proposal and opening the pull request…" />}
      {error && <ErrorBox message={error} />}
      {findings.length > 0 && <RefereePanel findings={findings} />}
      <div className="sheet">
        <div className="panel-label">Files ({extraFiles.length + 1}): BUILD.md (the pull request body), new specs and their stories</div>
        <pre className="code wrap">{sheet.markdown}</pre>
        {extraFiles.map((path) => (
          <details key={path}>
            <summary>{path}</summary>
            <Code>{sheet.files[path]}</Code>
          </details>
        ))}
      </div>
    </section>
  );
}
