import { checkDesign, designBrief, findApproval, type CommentLike, type DesignApproval, type FigmaNodeLike } from "../src/core/design.js";
import type { DesignCheck } from "../src/core/types.js";
import type { FetchFn } from "./contract.js";

/**
 * The small part of Figma's REST API the designer stage uses. Both calls take
 * the visitor's own token: it arrives in a header, is used for that request
 * only, and is never stored.
 */

const API = "https://api.figma.com/v1";

export class FigmaError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
    this.name = "FigmaError";
  }
}

async function call<T>(fetchFn: FetchFn, token: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(`${API}${path}`, {
      ...init,
      headers: { "x-figma-token": token, ...(init.headers as Record<string, string> | undefined) },
    });
  } catch {
    throw new FigmaError("Couldn't reach Figma. Check the connection and retry.");
  }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new FigmaError("Figma rejected the token. Use a personal access token with read and write on file comments.", 401);
    }
    if (res.status === 404) throw new FigmaError("Couldn't find that Figma file. Check the file URL in Settings.", 404);
    if (res.status === 429) throw new FigmaError("Figma is rate-limiting this token. Wait a minute and try again.", 429);
    throw new FigmaError(`Figma returned ${res.status}.`);
  }
  return (await res.json()) as T;
}

/** Posts the spec as a comment on the design system's Figma file. */
export async function postDesignComment(
  fetchFn: FetchFn,
  token: string,
  fileKey: string,
  spec: unknown
): Promise<{ commentId: string; brief: string }> {
  const brief = designBrief(spec);
  const res = await call<{ id?: unknown }>(fetchFn, token, `/files/${fileKey}/comments`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: brief }),
  });
  if (typeof res?.id !== "string") throw new FigmaError("Figma did not return a comment id.");
  return { commentId: res.id, brief };
}

/** Best-effort map of Figma VariableID -> variable name. Fails silently if the token lacks file_variables:read. */
async function readVariableNames(fetchFn: FetchFn, token: string, fileKey: string): Promise<Record<string, string> | undefined> {
  try {
    const res = await fetchFn(`${API}/files/${fileKey}/variables/local`, {
      headers: { "x-figma-token": token },
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { meta?: { variables?: Record<string, { name?: unknown }> } };
    const variables = data.meta?.variables;
    if (!variables || typeof variables !== "object") return undefined;
    const map: Record<string, string> = {};
    for (const [id, entry] of Object.entries(variables)) {
      if (typeof entry?.name === "string" && entry.name.trim()) map[id] = entry.name.trim();
    }
    return Object.keys(map).length > 0 ? map : undefined;
  } catch {
    return undefined;
  }
}

/** Best-effort PNG thumbnail URL for the matched component node. */
async function readThumbnailUrl(fetchFn: FetchFn, token: string, fileKey: string, nodeId: string): Promise<string | undefined> {
  try {
    const res = await fetchFn(`${API}/images/${fileKey}?ids=${encodeURIComponent(nodeId)}&format=png&scale=2`, {
      headers: { "x-figma-token": token },
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { images?: Record<string, unknown> };
    const url = data.images?.[nodeId];
    return typeof url === "string" && url.startsWith("https://") ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Reads the thread for a reply, and the file for the component the spec describes. */
export async function readDesign(
  fetchFn: FetchFn,
  token: string,
  fileKey: string,
  spec: unknown,
  commentId?: string,
  contractTokens?: unknown
): Promise<{ approval?: DesignApproval; check: DesignCheck }> {
  const file = await call<{ document: FigmaNodeLike }>(fetchFn, token, `/files/${fileKey}`);
  const variableNames = contractTokens ? await readVariableNames(fetchFn, token, fileKey) : undefined;
  const check = checkDesign(spec, file.document, { tokens: contractTokens, variableNames, includeNodeId: true });
  const thumbnailUrl = check.nodeId ? await readThumbnailUrl(fetchFn, token, fileKey, check.nodeId) : undefined;
  if (thumbnailUrl) check.thumbnailUrl = thumbnailUrl;
  if (!contractTokens && !thumbnailUrl) delete check.nodeId;
  if (!commentId) return { check };
  const { comments } = await call<{ comments?: CommentLike[] }>(fetchFn, token, `/files/${fileKey}/comments`);
  return { approval: findApproval(comments ?? [], commentId), check };
}
