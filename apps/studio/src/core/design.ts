import type { DesignCheck, DesignRecord, DesignTokenMatch } from "./types.js";

/**
 * The designer stage, without any network: what the Studio posts to Figma,
 * which comment reply counts as an approval, and whether the file the
 * designer worked in has the component the spec describes.
 *
 * A Figma personal access token can post and read comments, but only the
 * Plugin API can draw. So the Studio sends the spec as a comment on the
 * design system's file; a person designs it there and replies.
 */

/** The part of Figma's node tree this check reads. */
export interface FigmaNodeLike {
  id?: string;
  name: string;
  type: string;
  children?: FigmaNodeLike[];
  boundVariables?: Record<string, unknown>;
}

/** A comment as Figma's REST API returns it. */
export interface CommentLike {
  id: string;
  message: string;
  /** Set on a reply: the id of the comment it answers. */
  parent_id?: string;
  created_at?: string;
  user?: { handle?: string; name?: string };
}

export interface DesignApproval {
  approvedBy: string;
  approvedAt: string;
  note: string;
}

/** Case- and separator-insensitive, so "Date Chip" and "date-chip" are the same name. */
export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** A Figma file URL or a bare key, as the person pasted it. */
export function figmaFileKey(value: string): string | undefined {
  const text = value.trim();
  if (/^[A-Za-z0-9]{10,}$/.test(text)) return text;
  const url = /figma\.com\/(?:design|file)\/([A-Za-z0-9]{10,})/.exec(text);
  return url?.[1];
}

function specName(spec: unknown): string | undefined {
  const name = (spec as { name?: unknown } | undefined)?.name;
  return typeof name === "string" && name.trim() ? name.trim() : undefined;
}

/**
 * A prop with a fixed set of values becomes a Figma variant property. The
 * spec's `tone` is the designer's "Tone=Positive", so the axis name is what
 * the check looks for in the variant names.
 */
export function variantAxes(spec: unknown): string[] {
  const props = (spec as { props?: unknown } | undefined)?.props;
  if (!Array.isArray(props)) return [];
  return props.flatMap((raw) => {
    const prop = raw as { name?: unknown; values?: unknown };
    return typeof prop.name === "string" && Array.isArray(prop.values) && prop.values.length > 0 ? [prop.name] : [];
  });
}

function walk(node: FigmaNodeLike, visit: (n: FigmaNodeLike) => void): void {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}

function findComponent(root: FigmaNodeLike, name: string): FigmaNodeLike | undefined {
  let found: FigmaNodeLike | undefined;
  const target = normalizeName(name);
  walk(root, (node) => {
    if (found) return;
    if ((node.type === "COMPONENT_SET" || node.type === "COMPONENT") && normalizeName(node.name) === target) found = node;
  });
  return found;
}

function hasBoundVariable(node: FigmaNodeLike): boolean {
  let found = false;
  walk(node, (n) => {
    if (found) return;
    if (n.boundVariables && Object.keys(n.boundVariables).length > 0) found = true;
  });
  return found;
}

/** Extracts dot-separated leaf token paths (e.g. "color.brand.blue.500") from a DTCG token tree. */
export function flattenTokenNames(tokens: unknown): string[] {
  const out: string[] = [];
  const visit = (obj: unknown, prefix: string[]) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;
    const record = obj as Record<string, unknown>;
    if ("$value" in record && prefix.length > 0) {
      out.push(prefix.join("."));
      return;
    }
    for (const [key, value] of Object.entries(record)) {
      if (key.startsWith("$")) continue;
      visit(value, [...prefix, key]);
    }
  };
  visit(tokens, []);
  return out.sort();
}

function collectAliasIds(value: unknown, ids: Set<string>): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) collectAliasIds(item, ids);
    return;
  }
  const rec = value as Record<string, unknown>;
  if (typeof rec.id === "string" && rec.id.length > 0) {
    ids.add(rec.id);
    return;
  }
  for (const nested of Object.values(rec)) collectAliasIds(nested, ids);
}

/**
 * Compares resolved Figma variable names bound under `node` against the
 * design system's token paths. Separators ("/", ".", "-", "_") and casing
 * are ignored so "color/brand/blue/500" matches "color.brand.blue.500".
 */
export function diffBoundVariables(
  node: FigmaNodeLike,
  contractTokens: unknown,
  variableNames?: Record<string, string>
): { matchedTokens: DesignTokenMatch[]; unmatchedTokens: string[] } {
  const ids = new Set<string>();
  walk(node, (n) => {
    if (n.boundVariables) collectAliasIds(n.boundVariables, ids);
  });
  if (ids.size === 0 || !variableNames) return { matchedTokens: [], unmatchedTokens: [] };

  const tokenByNorm = new Map<string, string>();
  for (const token of flattenTokenNames(contractTokens)) {
    tokenByNorm.set(normalizeName(token), token);
  }

  const seenNames = new Set<string>();
  const matchedTokens: DesignTokenMatch[] = [];
  const unmatchedTokens: string[] = [];

  for (const id of ids) {
    const figmaName = variableNames[id];
    if (!figmaName || seenNames.has(figmaName)) continue;
    seenNames.add(figmaName);
    const token = tokenByNorm.get(normalizeName(figmaName));
    if (token) matchedTokens.push({ token, figmaName });
    else unmatchedTokens.push(figmaName);
  }
  return {
    matchedTokens: matchedTokens.sort((a, b) => a.token.localeCompare(b.token)),
    unmatchedTokens: unmatchedTokens.sort((a, b) => a.localeCompare(b)),
  };
}

export interface CheckDesignOptions {
  tokens?: unknown;
  variableNames?: Record<string, string>;
  includeNodeId?: boolean;
}

/**
 * Does the Figma file hold the component the spec describes? Two facts block:
 * a component (or component set) with the spec's name, and at least one node
 * under it bound to a shared variable rather than a raw colour or size. A
 * missing variant axis is reported but does not block: a designer may name
 * variants differently, and the full `check figma` matrix is the checker's job.
 */
export function checkDesign(spec: unknown, root: FigmaNodeLike, options?: CheckDesignOptions): DesignCheck {
  const name = specName(spec);
  const axes = variantAxes(spec);
  if (!name) return { ok: false, matched: [], missing: axes, issues: ["the spec has no component name to look for"] };

  const node = findComponent(root, name);
  if (!node) {
    return { ok: false, matched: [], missing: axes, issues: [`no component or component set named "${name}" in the Figma file`] };
  }

  const childNames = (node.children ?? []).map((child) => normalizeName(child.name));
  const matched = axes.filter((axis) => childNames.some((child) => child.includes(normalizeName(axis))));
  const missing = axes.filter((axis) => !matched.includes(axis));
  const issues: string[] = [];
  if (!hasBoundVariable(node)) {
    issues.push(`nothing under "${name}" is bound to a shared variable: fills and text should use the design system's variables, not raw values`);
  }
  const tokenDiff = options?.tokens && options?.variableNames ? diffBoundVariables(node, options.tokens, options.variableNames) : undefined;
  const hasTokenDiff = tokenDiff && (tokenDiff.matchedTokens.length > 0 || tokenDiff.unmatchedTokens.length > 0);
  const includeNodeId = Boolean(options?.includeNodeId || options?.tokens);
  return {
    ok: issues.length === 0,
    matched,
    missing,
    issues,
    ...(includeNodeId && node.id ? { nodeId: node.id } : {}),
    ...(hasTokenDiff ? tokenDiff : {}),
  };
}

/** The comment a designer reads: the spec in words, and how to approve it. */
export function designBrief(spec: unknown): string {
  const s = (spec ?? {}) as { name?: unknown; id?: unknown; description?: unknown; props?: unknown; states?: unknown };
  const name = typeof s.name === "string" && s.name ? s.name : "New component";
  const lines = [`New component for review: ${name}`, "", `id: ${typeof s.id === "string" ? s.id : "?"}`];
  if (typeof s.description === "string" && s.description) lines.push("", `What it is: ${s.description}`);

  const props = Array.isArray(s.props) ? (s.props as { name?: unknown; type?: unknown; required?: unknown; values?: unknown }[]) : [];
  if (props.length > 0) {
    lines.push("", "Props:");
    for (const prop of props) {
      const values = Array.isArray(prop.values) && prop.values.length > 0 ? ` (${prop.values.join(" | ")})` : "";
      lines.push(`- ${String(prop.name)}${prop.required ? " *" : ""}: ${String(prop.type)}${values}`);
    }
  }
  const states = Array.isArray(s.states) ? s.states.filter((v): v is string => typeof v === "string") : [];
  if (states.length > 0) lines.push("", `States: ${states.join(", ")}`);

  lines.push(
    "",
    `Please design this in this file and name the component "${name}". Bind fills and text to the shared variables.`,
    `Reply "Approved" to this comment when the design is ready. The Studio will not hand the component off until it reads your approval and finds the component here.`
  );
  const text = lines.join("\n");
  return text.length > 4000 ? `${text.slice(0, 3990)}…` : text;
}

/** A reply to the Studio's comment that approves the design. */
const APPROVES = /\bapprov(?:e|ed)\b/i;

export function findApproval(comments: CommentLike[], rootId: string): DesignApproval | undefined {
  const reply = comments.find((comment) => comment.parent_id === rootId && APPROVES.test(comment.message));
  if (!reply) return undefined;
  return {
    approvedBy: reply.user?.handle || reply.user?.name || "a designer",
    approvedAt: reply.created_at ?? "",
    note: reply.message.trim(),
  };
}

/** Both facts the hand-off gate needs: someone approved, and Figma still has the component. */
export function designApproved(record: DesignRecord | undefined): boolean {
  return Boolean(record?.approvedBy && record.check?.ok);
}

/** Only the Studio can say what it posted; this keeps the session self-describing. */
export function designStatus(record: DesignRecord | undefined): "not-sent" | "sent" | "approved" | "mismatch" {
  if (!record?.commentId) return "not-sent";
  if (designApproved(record)) return "approved";
  return record.approvedBy ? "mismatch" : "sent";
}
