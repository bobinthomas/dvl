import { useEffect, useState } from "react";
import { PRODUCT_NAME } from "@dvl/core/brand";
import { detectProvider } from "../core/providers.js";
import { api, ApiError, type ContractResponse } from "./api.js";
import { getSettings, PROVIDER_OPTIONS, type Provider, type Settings } from "./settings.js";

const KEY_LINKS: Record<Provider, { label: string; href: string } | undefined> = {
  anthropic: { label: "Anthropic Console", href: "https://console.anthropic.com/settings/keys" },
  gemini: { label: "Google AI Studio", href: "https://aistudio.google.com/apikey" },
  openrouter: { label: "OpenRouter", href: "https://openrouter.ai/keys" },
  openai: { label: "OpenAI", href: "https://platform.openai.com/api-keys" },
  custom: undefined,
};

type PreflightState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "ok"; ref: string; count: number }
  | { kind: "error"; message: string };

/**
 * Bring your own key: the visitor's key, from any supported provider, pays for the model, an
 * optional GitHub token reads private repos and opens the pull request, and
 * the repo is whichever design system they want to work against.
 */
export function Setup({ message, onSave, onCancel }: { message?: string; onSave: (s: Settings) => void; onCancel?: () => void }) {
  const [form, setForm] = useState<Settings>(() => getSettings() ?? { provider: "anthropic", apiKey: "", model: "", baseUrl: "", githubToken: "", figmaToken: "", figmaFile: "", repo: "", branch: "" });
  const [defaults, setDefaults] = useState<{ repo: string; branch: string }>();
  const [preflight, setPreflight] = useState<PreflightState>({ kind: "idle" });

  useEffect(() => {
    api<{ repo: string; branch: string }>("config", {})
      .then((d) => {
        setDefaults(d);
        setForm((f) => ({ ...f, repo: f.repo || d.repo, branch: f.branch || d.branch }));
      })
      .catch(() => undefined);
  }, []);

  const set = (key: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    if (key === "repo" || key === "branch" || key === "githubToken") setPreflight({ kind: "idle" });
  };
  /** Any key works: the provider is read from the key unless the visitor chose a custom endpoint. */
  const setKey = (e: React.ChangeEvent<HTMLInputElement>) => {
    const apiKey = e.target.value;
    const detected = detectProvider(apiKey);
    setForm((f) => ({ ...f, apiKey, provider: f.provider === "custom" || !detected ? f.provider : detected }));
  };
  const filled = (v: string) => v.trim() !== "";
  const provider = PROVIDER_OPTIONS.find((p) => p.id === form.provider) ?? PROVIDER_OPTIONS[0];
  const keyLink = KEY_LINKS[form.provider];
  const canTestRepo = filled(form.repo) && filled(form.branch) && preflight.kind !== "checking";
  const ready = filled(form.apiKey) && filled(form.repo) && filled(form.branch) && (form.provider !== "custom" || filled(form.baseUrl));

  const testRepo = async () => {
    if (!canTestRepo) return;
    setPreflight({ kind: "checking" });
    try {
      const headers: Record<string, string> = {
        "x-contract-repo": form.repo.trim(),
        "x-contract-branch": form.branch.trim(),
      };
      if (form.githubToken.trim()) headers["x-github-token"] = form.githubToken.trim();
      const res = await api<ContractResponse>("contract", {}, headers);
      setPreflight({ kind: "ok", ref: res.ref, count: res.specs.length });
    } catch (err) {
      setPreflight({ kind: "error", message: err instanceof ApiError ? err.message : String(err) });
    }
  };

  return (
    <div className="gate">
      <form
        className="gate-card setup"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSave(form);
        }}
      >
        <h1>{PRODUCT_NAME}</h1>
        <p className="muted small">From a product request to components your design system already has, checked at every step.</p>
        {message && <p className="error-box" role="alert">{message}</p>}

        <div className="setup-row model-row">
          <div>
            <label htmlFor="provider">Model provider</label>
            <select id="provider" name="provider" value={form.provider} onChange={set("provider")}>
              {PROVIDER_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="model">Model <span className="muted">(optional)</span></label>
            <input id="model" name="model" spellCheck={false} value={form.model} onChange={set("model")} placeholder={provider.modelHint} />
          </div>
        </div>
        <p className="muted small">Leave empty to use the first model your key can use.</p>
        {form.provider === "custom" && (
          <>
            <label htmlFor="base-url">Base URL</label>
            <input id="base-url" name="baseUrl" spellCheck={false} value={form.baseUrl} onChange={set("baseUrl")} placeholder="https://…/v1 (before /chat/completions)" />
          </>
        )}

        <label htmlFor="api-key">API key</label>
        <input id="api-key" name="apiKey" type="password" autoComplete="off" spellCheck={false} autoFocus={!form.apiKey} value={form.apiKey} onChange={setKey} />
        <p className="muted small">
          Provider is auto-detected from the key.{keyLink && <> Get one from <a href={keyLink.href} target="_blank" rel="noreferrer">{keyLink.label}</a>.</>} Every proposal is checked the same way whichever model you use.
        </p>

        <div className="setup-row repo-row">
          <div>
            <label htmlFor="repo">Design system repo</label>
            <input id="repo" name="repo" spellCheck={false} value={form.repo} onChange={set("repo")} placeholder={defaults?.repo ?? "owner/name"} />
          </div>
          <div>
            <label htmlFor="branch">Branch</label>
            <input id="branch" name="branch" spellCheck={false} value={form.branch} onChange={set("branch")} placeholder={defaults?.branch ?? "main"} />
          </div>
          <div className="preflight-btn-cell">
            <button type="button" className="btn small" disabled={!canTestRepo} onClick={() => void testRepo()}>
              {preflight.kind === "checking" ? "Checking…" : "Test repo"}
            </button>
          </div>
        </div>
        {preflight.kind === "ok" && (
          <p className="preflight ok small" role="status">
            Connected to <code>{preflight.ref}</code> · {preflight.count} component{preflight.count === 1 ? "" : "s"}
          </p>
        )}
        {preflight.kind === "error" && (
          <p className="preflight error small" role="alert">{preflight.message}</p>
        )}

        <label htmlFor="github-token">GitHub token <span className="muted">(optional)</span></label>
        <input id="github-token" name="githubToken" type="password" autoComplete="off" spellCheck={false} value={form.githubToken} onChange={set("githubToken")} placeholder="github_pat_…" />
        <p className="muted small">
          For private repos and opening PRs (<a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">fine-grained token</a>: Contents + Pull requests). Without one, download the zip.
        </p>

        <div className="setup-row figma-row">
          <div>
            <label htmlFor="figma-token">Figma token <span className="muted">(optional)</span></label>
            <input id="figma-token" name="figmaToken" type="password" autoComplete="off" spellCheck={false} value={form.figmaToken} onChange={set("figmaToken")} placeholder="figd_…" />
          </div>
          <div>
            <label htmlFor="figma-file">Figma file <span className="muted">(optional)</span></label>
            <input id="figma-file" name="figmaFile" spellCheck={false} value={form.figmaFile} onChange={set("figmaFile")} placeholder="figma.com/design/…" />
          </div>
        </div>
        <p className="muted small">
          Posts new component specs as comments, reads designer approval, and diffs bound variables against tokens.
        </p>

        <p className="muted small">Keys stay in this browser tab and are never stored by the server.</p>
        <div className="row setup-footer">
          <button className="btn primary" type="submit" disabled={!ready}>Start</button>
          {onCancel && <button className="btn" type="button" onClick={onCancel}>Cancel</button>}
          <span className="muted small setup-replays">
            No key? <a href="?replay=demo">Watch a session</a> · <a href="?replay=agent">Replay an agent run</a>.
          </span>
        </div>
      </form>
    </div>
  );
}
