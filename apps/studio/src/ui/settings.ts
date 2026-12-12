import { CLI_COMMAND } from "@dvl/core/brand";

/**
 * What the visitor brings: their Anthropic key, an optional GitHub token, and
 * the design system to work against. Kept in sessionStorage, so it is gone
 * when the tab closes, and sent to the Studio server on each request only.
 */
export interface Settings {
  anthropicKey: string;
  githubToken: string;
  repo: string;
  branch: string;
}

const SETTINGS_KEY = `${CLI_COMMAND}-studio-settings`;
let memory: Settings | undefined;

const isSettings = (v: unknown): v is Settings =>
  typeof v === "object" && v !== null && ["anthropicKey", "githubToken", "repo", "branch"].every((k) => typeof (v as Record<string, unknown>)[k] === "string");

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
  memory = value && {
    anthropicKey: value.anthropicKey.trim(),
    githubToken: value.githubToken.trim(),
    repo: value.repo.trim(),
    branch: value.branch.trim(),
  };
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
  if (s.anthropicKey) headers["x-anthropic-key"] = s.anthropicKey;
  if (s.githubToken) headers["x-github-token"] = s.githubToken;
  if (s.repo) headers["x-contract-repo"] = s.repo;
  if (s.branch) headers["x-contract-branch"] = s.branch;
  return headers;
}

/** A session is built against one design system; pointing at another starts a new one. */
export function targetChanged(before: Settings | undefined, after: Settings): boolean {
  return before !== undefined && (before.repo.trim() !== after.repo.trim() || before.branch.trim() !== after.branch.trim());
}
