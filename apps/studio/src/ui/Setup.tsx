import { useEffect, useState } from "react";
import { PRODUCT_NAME } from "@dvl/core/brand";
import { detectProvider } from "../core/providers.js";
import { api } from "./api.js";
import { getSettings, PROVIDER_OPTIONS, type Provider, type Settings } from "./settings.js";

const KEY_LINKS: Record<Provider, { label: string; href: string } | undefined> = {
  anthropic: { label: "Anthropic Console", href: "https://console.anthropic.com/settings/keys" },
  gemini: { label: "Google AI Studio", href: "https://aistudio.google.com/apikey" },
  openrouter: { label: "OpenRouter", href: "https://openrouter.ai/keys" },
  openai: { label: "OpenAI", href: "https://platform.openai.com/api-keys" },
  custom: undefined,
};

/**
 * Bring your own key: the visitor's key, from any supported provider, pays for the model, an
 * optional GitHub token reads private repos and opens the pull request, and
 * the repo is whichever design system they want to work against.
 */
export function Setup({ message, onSave, onCancel }: { message?: string; onSave: (s: Settings) => void; onCancel?: () => void }) {
  const [form, setForm] = useState<Settings>(() => getSettings() ?? { provider: "anthropic", apiKey: "", model: "", baseUrl: "", githubToken: "", figmaToken: "", figmaFile: "", repo: "", branch: "" });
  const [defaults, setDefaults] = useState<{ repo: string; branch: string }>();

  useEffect(() => {
    api<{ repo: string; branch: string }>("config", {})
      .then((d) => {
        setDefaults(d);
        setForm((f) => ({ ...f, repo: f.repo || d.repo, branch: f.branch || d.branch }));
      })
      .catch(() => undefined);
  }, []);

  const set = (key: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  /** Any key works: the provider is read from the key unless the visitor chose a custom endpoint. */
  const setKey = (e: React.ChangeEvent<HTMLInputElement>) => {
    const apiKey = e.target.value;
    const detected = detectProvider(apiKey);
    setForm((f) => ({ ...f, apiKey, provider: f.provider === "custom" || !detected ? f.provider : detected }));
  };
  const filled = (v: string) => v.trim() !== "";
  const provider = PROVIDER_OPTIONS.find((p) => p.id === form.provider) ?? PROVIDER_OPTIONS[0];
  const keyLink = KEY_LINKS[form.provider];
  const ready = filled(form.apiKey) && filled(form.repo) && filled(form.branch) && (form.provider !== "custom" || filled(form.baseUrl));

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

        <div className="setup-row model-row">
          <div>
            <label htmlFor="provider">Model provider</label>
            <select id="provider" value={form.provider} onChange={set("provider")}>
              {PROVIDER_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="model">Model <span className="muted">(optional)</span></label>
            <input id="model" spellCheck={false} value={form.model} onChange={set("model")} placeholder={provider.modelHint} />
          </div>
        </div>
        <p className="muted small">Leave the model empty and the Studio uses the first model your key can use.</p>
        {form.provider === "custom" && (
          <>
            <label htmlFor="base-url">Base URL</label>
            <input id="base-url" spellCheck={false} value={form.baseUrl} onChange={set("baseUrl")} placeholder="https://…/v1 (the part before /chat/completions)" />
          </>
        )}

        <label htmlFor="api-key">API key</label>
        <input id="api-key" type="password" autoComplete="off" spellCheck={false} autoFocus={!form.apiKey} value={form.apiKey} onChange={setKey} />
        <p className="muted small">
          The provider is read from the key, and you can change it above. Pays for the model calls.{keyLink && <> Get one from <a href={keyLink.href} target="_blank" rel="noreferrer">{keyLink.label}</a>.</>} Every proposal is checked the same way whichever model you use; weaker models just get sent back more often.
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

        <div className="setup-row">
          <div>
            <label htmlFor="figma-token">Figma token <span className="muted">(optional)</span></label>
            <input id="figma-token" type="password" autoComplete="off" spellCheck={false} value={form.figmaToken} onChange={set("figmaToken")} placeholder="figd_…" />
          </div>
          <div>
            <label htmlFor="figma-file">Figma file <span className="muted">(optional)</span></label>
            <input id="figma-file" spellCheck={false} value={form.figmaFile} onChange={set("figmaFile")} placeholder="https://www.figma.com/design/…" />
          </div>
        </div>
        <p className="muted small">
          Needed to send a new component to a designer. Use a Figma personal access token with read and write on file comments, and the file the design system lives in.
          The Studio posts the spec as a comment there, and reads the designer's reply and the component.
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
