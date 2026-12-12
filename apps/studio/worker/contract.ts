import { CONFIG_FILE } from "@dvl/core/brand";
import { ComponentSpecSchema, type ComponentSpec } from "@dvl/core/schema";
import type { TokenTree } from "@dvl/core/tokens";
import type { Contract } from "../src/core/types.js";

export interface GitHubEnv {
  GITHUB_TOKEN: string;
  /** owner/name of the design system repo, e.g. set in wrangler.jsonc vars. */
  CONTRACT_REPO: string;
  CONTRACT_BRANCH: string;
}

export type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const TTL_MS = 60_000;
let cache: { contract: Contract; at: number } | undefined;

/** Tests start each case from an empty cache. */
export function resetContractCache(): void {
  cache = undefined;
}

export class ContractUnavailable extends Error {}

export function githubHeaders(env: GitHubEnv, accept = "application/vnd.github+json"): HeadersInit {
  return {
    authorization: `Bearer ${env.GITHUB_TOKEN}`,
    accept,
    "user-agent": "design-system-studio",
    "x-github-api-version": "2022-11-28",
  };
}

async function getJson<T>(fetchFn: FetchFn, url: string, env: GitHubEnv): Promise<T> {
  const res = await fetchFn(url, { headers: githubHeaders(env) });
  if (!res.ok) throw new ContractUnavailable(`GitHub ${res.status} for ${url}`);
  return (await res.json()) as T;
}

async function getRaw(fetchFn: FetchFn, env: GitHubEnv, path: string, sha: string): Promise<string> {
  const url = `https://api.github.com/repos/${env.CONTRACT_REPO}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${sha}`;
  const res = await fetchFn(url, { headers: githubHeaders(env, "application/vnd.github.raw") });
  if (!res.ok) throw new ContractUnavailable(`GitHub ${res.status} for ${path}`);
  return res.text();
}

async function fetchContract(env: GitHubEnv, fetchFn: FetchFn): Promise<Contract> {
  const api = `https://api.github.com/repos/${env.CONTRACT_REPO}`;
  const tree = await getJson<{ sha: string; tree: { path: string; type: string }[] }>(fetchFn, `${api}/git/trees/${env.CONTRACT_BRANCH}?recursive=1`, env);
  const config = JSON.parse(await getRaw(fetchFn, env, CONFIG_FILE, tree.sha)) as { components: string; tokens: string };
  const componentsDir = config.components.replace(/\/+$/, "");
  const specPaths = tree.tree
    .filter((e) => e.type === "blob" && e.path.startsWith(`${componentsDir}/`) && e.path.endsWith("/spec.json") && e.path.split("/").length === componentsDir.split("/").length + 2)
    .map((e) => e.path)
    .sort();

  const [tokensRaw, ...specRaws] = await Promise.all([config.tokens, ...specPaths].map((p) => getRaw(fetchFn, env, p, tree.sha)));
  const specs: ComponentSpec[] = [];
  for (const raw of specRaws) {
    const parsed = ComponentSpecSchema.safeParse(JSON.parse(raw));
    if (parsed.success) specs.push(parsed.data);
  }
  return { specs, tokens: JSON.parse(tokensRaw) as TokenTree, ref: `${env.CONTRACT_REPO}@${tree.sha.slice(0, 7)}` };
}

/**
 * The design system at the tip of its branch, cached for a minute. If GitHub
 * fails, the last good copy is served; with no copy, ContractUnavailable.
 */
export async function loadContract(env: GitHubEnv, fetchFn: FetchFn, now = Date.now()): Promise<Contract> {
  if (cache && now - cache.at < TTL_MS) return cache.contract;
  try {
    const contract = await fetchContract(env, fetchFn);
    cache = { contract, at: now };
    return contract;
  } catch (err) {
    if (cache) return cache.contract;
    throw err instanceof ContractUnavailable ? err : new ContractUnavailable(String(err));
  }
}
