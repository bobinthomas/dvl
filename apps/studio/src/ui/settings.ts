import { CLI_COMMAND } from "@dvl/core/brand";

export const PROVIDER_OPTIONS = [
  { id: "anthropic", label: "Anthropic", modelHint: "default: claude-opus-5-5" },
  { id: "gemini", label: "Google Gemini", modelHint: "empty: the first model your key can use" },
  { id: "openrouter", label: "OpenRouter", modelHint: "empty: the first model your key can use" },
  { id: "openai", label: "OpenAI", modelHint: "empty: the first model your key can use" },
  { id: "custom", label: "Other (OpenAI-compatible)", modelHint: "the model id your endpoint expects" },
] as const;
export type Provider = (typeof PROVIDER_OPTIONS)[number]["id"];

/**
 * What the visitor brings: a model provider and key, an optional GitHub token, and
 * the design system to work against. Kept in sessionStorage, so it is gone
 * when the tab closes, and sent to the Studio server on each request only.
 */
export interface Settings {
  provider: Provider;
  apiKey: string;
  /** Empty uses the provider's default (Anthropic only). */
  model: string;
  /** Only for a custom endpoint. */
  baseUrl: string;
  githubToken: string;
  /** Optional: posts a new spec as a comment on the design system's Figma file. */
  figmaToken: string;
  /** A Figma file URL or key. */
  figmaFile: string;
  repo: string;
  branch: string;
}

const SETTINGS_KEY = `${CLI_COMMAND}-studio-settings`;
let memory: Settings | undefined;

const FIELDS = ["provider", "apiKey", "model", "baseUrl", "githubToken", "figmaToken", "figmaFile", "repo", "branch"] as const;
const isSettings = (v: unknown): v is Settings =>
  typeof v === "object" &&
  v !== null &&
  FIELDS.every((k) => typeof (v as Record<string, unknown>)[k] === "string") &&
  PROVIDER_OPTIONS.some((p) => p.id === (v as Settings).provider);

export function getSettings(): Settings | undefined {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(SETTINGS_KEY);
  } catch {
    return memory; // storage blocked
  }
  if (raw === null) return memory;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isSettings(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function saveSettings(value: Settings | undefined): void {
  memory = value && (Object.fromEntries(FIELDS.map((k) => [k, value[k].trim()])) as unknown as Settings);
  try {
    if (memory) sessionStorage.setItem(SETTINGS_KEY, JSON.stringify(memory));
    else sessionStorage.removeItem(SETTINGS_KEY);
  } catch {
    /* storage blocked: keep it in memory for this page */
  }
}

export function settingsHeaders(): Record<string, string> {
  const s = getSettings();
  if (!s) return {};
  const headers: Record<string, string> = {};
  headers["x-model-provider"] = s.provider;
  if (s.apiKey) headers["x-model-key"] = s.apiKey;
  if (s.model) headers["x-model-name"] = s.model;
  if (s.provider === "custom" && s.baseUrl) headers["x-model-base-url"] = s.baseUrl;
  if (s.githubToken) headers["x-github-token"] = s.githubToken;
  if (s.figmaToken) headers["x-figma-token"] = s.figmaToken;
  if (s.figmaFile) headers["x-figma-file"] = s.figmaFile;
  if (s.repo) headers["x-contract-repo"] = s.repo;
  if (s.branch) headers["x-contract-branch"] = s.branch;
  return headers;
}

/** A session is built against one design system; pointing at another starts a new one. */
export function targetChanged(before: Settings | undefined, after: Settings): boolean {
  return before !== undefined && (before.repo.trim() !== after.repo.trim() || before.branch.trim() !== after.branch.trim());
}
