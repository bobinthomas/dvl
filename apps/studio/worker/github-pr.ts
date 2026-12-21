import { githubHeaders, type FetchFn, type GitHubEnv } from "./contract.js";

/** FNV-1a, 6 hex chars: a stable suffix so two sessions never share a branch name. */
export function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0").slice(0, 6);
}

async function call<T>(fetchFn: FetchFn, env: GitHubEnv, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetchFn(`https://api.github.com/repos/${env.CONTRACT_REPO}${path}`, {
    method,
    headers: { ...githubHeaders(env), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path} failed with ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

/** One branch, one commit with every file, one pull request against the contract's branch. */
export async function openPullRequest(
  env: GitHubEnv,
  fetchFn: FetchFn,
  files: Record<string, string>,
  branchSlug: string,
  title: string,
  body: string
): Promise<{ url: string; branch: string }> {
  const base = await call<{ object: { sha: string } }>(fetchFn, env, "GET", `/git/ref/heads/${env.CONTRACT_BRANCH}`);
  const tree = await call<{ sha: string }>(fetchFn, env, "POST", "/git/trees", {
    base_tree: base.object.sha,
    tree: Object.keys(files)
      .sort()
      .map((path) => ({ path, mode: "100644", type: "blob", content: files[path] })),
  });
  const commit = await call<{ sha: string }>(fetchFn, env, "POST", "/git/commits", { message: title, tree: tree.sha, parents: [base.object.sha] });
  const branch = `studio/${branchSlug}`;
  await call(fetchFn, env, "POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: commit.sha });
  const pr = await call<{ html_url: string }>(fetchFn, env, "POST", "/pulls", { title, head: branch, base: env.CONTRACT_BRANCH, body });
  return { url: pr.html_url, branch };
}
