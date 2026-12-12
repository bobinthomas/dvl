import { CONFIG_FILE } from "@dvl/core/brand";
import { ComponentSpecSchema, type ComponentSpec } from "@dvl/core/schema";
import type { TokenTree } from "@dvl/core/tokens";
import type { Contract } from "../src/core/types.js";

/** Which design system to read and write, and the visitor's GitHub token ("" for none). Built per request. */
export interface GitHubEnv {
  GITHUB_TOKEN: string;
  /** owner/name of the design system repo. */
  CONTRACT_REPO: string;
  CONTRACT_BRANCH: string;
}

export type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const TTL_MS = 60_000;
const MAX_ENTRIES = 50;
const cache = new Map<string, { contract: Contract; at: number }>();

/** Tests start each case from an empty cache. */
export function resetContractCache(): void {
  cache.clear();
}

/** GitHub couldn't give us the design system. `status` is what the Studio answers with. */
export class ContractUnavailable extends Error {
  constructor(message: string, readonly status = 503) {
    super(message);
  }
}

const REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const BRANCH_RE = /^[A-Za-z0-9._-][A-Za-z0-9._/-]{0,199}$/;

/** Repo and branch go into GitHub URLs, so anything that could change the path is refused. */
export function validTarget(repo: string, branch: string): string | undefined {
  if (!REPO_RE.test(repo) || repo.split("/")[1].startsWith(".")) return `"${repo}" isn't a GitHub repo. Use owner/name.`;
  if (!BRANCH_RE.test(branch) || branch.includes("..") || branch.includes("//") || branch.endsWith("/")) return `"${branch}" isn't a valid branch name.`;
  return undefined;
}

export function githubHeaders(env: GitHubEnv, accept = "application/vnd.github+json"): Record<string, string> {
  const headers: Record<string, string> = {
    accept,
    "user-agent": "design-system-studio",
    "x-github-api-version": "2022-11-28",
  };
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  return headers;
}

function unavailable(env: GitHubEnv, status: number, what: string): ContractUnavailable {
  if (status === 401) return new ContractUnavailable("GitHub rejected your token. Check it in Settings.", 401);
  if (status === 404) {
    return new ContractUnavailable(
      `Couldn't find ${env.CONTRACT_REPO} at branch ${env.CONTRACT_BRANCH}. Check the name${env.GITHUB_TOKEN ? ", and that your token can read it" : ", or add a GitHub token if the repo is private"}.`,
      404
    );
  }
  if ((status === 403 || status === 429) && !env.GITHUB_TOKEN) {
    return new ContractUnavailable("GitHub is limiting reads without a token. Add a GitHub token in Settings, or try again later.", 503);
  }
  return new ContractUnavailable(`Couldn't load the design system from GitHub (${status} for ${what}). Try again in a minute.`, 503);
}

async function get(fetchFn: FetchFn, env: GitHubEnv, url: string, what: string, accept?: string): Promise<Response> {
  const res = await fetchFn(url, { headers: githubHeaders(env, accept) });
  if (!res.ok) throw unavailable(env, res.status, what);
  return res;
}

/** One file at one commit. Without a token, raw.githubusercontent.com spares the anonymous API quota. */
async function getRaw(fetchFn: FetchFn, env: GitHubEnv, path: string, sha: string): Promise<string> {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const url = env.GITHUB_TOKEN
    ? `https://api.github.com/repos/${env.CONTRACT_REPO}/contents/${encoded}?ref=${sha}`
    : `https://raw.githubusercontent.com/${env.CONTRACT_REPO}/${sha}/${encoded}`;
  const res = await fetchFn(url, { headers: githubHeaders(env, "application/vnd.github.raw") });
  if (res.status === 404 && path === CONFIG_FILE) {
    throw new ContractUnavailable(`${env.CONTRACT_REPO} has no ${CONFIG_FILE} at its root, so it isn't set up as a design system the Studio can check against.`, 422);
  }
  if (!res.ok) throw unavailable(env, res.status, path);
  return res.text();
}

async function fetchContract(env: GitHubEnv, fetchFn: FetchFn): Promise<Contract> {
  const api = `https://api.github.com/repos/${env.CONTRACT_REPO}`;
  const sha = (await (await get(fetchFn, env, `${api}/commits/${env.CONTRACT_BRANCH}`, "the branch", "application/vnd.github.sha")).text()).trim();
  const tree = (await (await get(fetchFn, env, `${api}/git/trees/${sha}?recursive=1`, "the file list")).json()) as { tree: { path: string; type: string }[] };
  const config = JSON.parse(await getRaw(fetchFn, env, CONFIG_FILE, sha)) as { components: string; tokens: string };
  const componentsDir = config.components.replace(/\/+$/, "");
  const specPaths = tree.tree
    .filter((e) => e.type === "blob" && e.path.startsWith(`${componentsDir}/`) && e.path.endsWith("/spec.json") && e.path.split("/").length === componentsDir.split("/").length + 2)
    .map((e) => e.path)
    .sort();

  const [tokensRaw, ...specRaws] = await Promise.all([config.tokens, ...specPaths].map((p) => getRaw(fetchFn, env, p, sha)));
  const specs: ComponentSpec[] = [];
  for (const raw of specRaws) {
    const parsed = ComponentSpecSchema.safeParse(JSON.parse(raw));
    if (parsed.success) specs.push(parsed.data);
  }
  return { specs, tokens: JSON.parse(tokensRaw) as TokenTree, ref: `${env.CONTRACT_REPO}@${sha.slice(0, 7)}` };
}

/** The token is part of the cache key, so a private repo read with one token is never served without it. */
async function cacheKey(env: GitHubEnv): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.GITHUB_TOKEN));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${env.CONTRACT_REPO}@${env.CONTRACT_BRANCH}#${hex}`;
}

/**
 * The design system at the tip of its branch, cached for a minute per repo,
 * branch and token. If GitHub fails, the last good copy is served; with no
 * copy, ContractUnavailable. Not-found, bad-token and missing-config answers
 * are never masked by a stale copy.
 */
export async function loadContract(env: GitHubEnv, fetchFn: FetchFn, now = Date.now()): Promise<Contract> {
  const key = await cacheKey(env);
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.contract;
  try {
    const contract = await fetchContract(env, fetchFn);
    cache.delete(key);
    cache.set(key, { contract, at: now });
    while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    return contract;
  } catch (err) {
    const status = err instanceof ContractUnavailable ? err.status : 503;
    if (hit && status === 503) return hit.contract;
    throw err instanceof ContractUnavailable ? err : new ContractUnavailable(`Couldn't load the design system from GitHub: ${String(err)}`);
  }
}
