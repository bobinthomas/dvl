import { useEffect, useState } from "react";
import { PRODUCT_NAME } from "@dvl/core/brand";
import { api } from "./api.js";
import { getSettings, type Settings } from "./settings.js";

/**
 * Bring your own key: the visitor's Anthropic key pays for the model, an
 * optional GitHub token reads private repos and opens the pull request, and
 * the repo is whichever design system they want to work against.
 */
export function Setup({ message, onSave, onCancel }: { message?: string; onSave: (s: Settings) => void; onCancel?: () => void }) {
  const [form, setForm] = useState<Settings>(() => getSettings() ?? { anthropicKey: "", githubToken: "", repo: "", branch: "" });
  const [defaults, setDefaults] = useState<{ repo: string; branch: string }>();

  useEffect(() => {
    api<{ repo: string; branch: string }>("config", {})
      .then((d) => {
        setDefaults(d);
        setForm((f) => ({ ...f, repo: f.repo || d.repo, branch: f.branch || d.branch }));
      })
      .catch(() => undefined);
  }, []);

  const set = (key: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const ready = form.anthropicKey.trim() !== "" && form.repo.trim() !== "" && form.branch.trim() !== "";

  return (
    <div className="gate">
      <form
        className="gate-card setup"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSave(form);
        }}
      >
        <h1>{PRODUCT_NAME} Studio</h1>
        <p>From a product request to components your design system already has, checked at every step.</p>
        {message && <p className="error-box" role="alert">{message}</p>}

        <label htmlFor="anthropic-key">Anthropic API key</label>
        <input id="anthropic-key" type="password" autoComplete="off" spellCheck={false} autoFocus={!form.anthropicKey} value={form.anthropicKey} onChange={set("anthropicKey")} placeholder="sk-ant-…" />
        <p className="muted small">
          Pays for the model calls. Get one from the <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">Anthropic Console</a>.
        </p>

        <div className="setup-row">
          <div>
            <label htmlFor="repo">Design system repo</label>
            <input id="repo" spellCheck={false} value={form.repo} onChange={set("repo")} placeholder={defaults?.repo ?? "owner/name"} />
          </div>
          <div>
            <label htmlFor="branch">Branch</label>
            <input id="branch" spellCheck={false} value={form.branch} onChange={set("branch")} placeholder={defaults?.branch ?? "main"} />
          </div>
        </div>

        <label htmlFor="github-token">GitHub token <span className="muted">(optional)</span></label>
        <input id="github-token" type="password" autoComplete="off" spellCheck={false} value={form.githubToken} onChange={set("githubToken")} placeholder="github_pat_…" />
        <p className="muted small">
          Needed for a private repo and to open the pull request. Use a{" "}
          <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">fine-grained token</a> for this repo only, with read and write on Contents and Pull requests. Without one you can still download the result as a zip.
        </p>

        <p className="muted small">Your keys stay in this browser tab and are cleared when you close it. The Studio server uses them for each request and never stores them.</p>
        <div className="row">
          <button className="btn primary" type="submit" disabled={!ready}>Start</button>
          {onCancel && <button className="btn" type="button" onClick={onCancel}>Cancel</button>}
        </div>
        <p className="muted small">
          No key? <a href="?replay=demo">Watch a recorded session</a>.
        </p>
      </form>
    </div>
  );
}
