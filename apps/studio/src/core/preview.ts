import type { TokenTree } from "@dvl/core/tokens";
import type { UsageNode } from "../core/types.js";

/**
 * Generates self-contained, script-free HTML previews for sandboxed iframes
 * (`sandbox=""`). All dynamic values are strictly HTML-escaped and styled from
 * the contract's resolved design tokens.
 */

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Flattens a DTCG TokenTree and resolves simple `{a.b.c}` alias references. */
export function resolveTokens(tokens: TokenTree | unknown): Record<string, string> {
  const raw: Record<string, string> = {};
  const visit = (node: unknown, path: string[]) => {
    if (!node || typeof node !== "object" || Array.isArray(node)) return;
    const rec = node as Record<string, unknown>;
    if ("$value" in rec && path.length > 0 && (typeof rec.$value === "string" || typeof rec.$value === "number")) {
      raw[path.join(".")] = String(rec.$value);
      return;
    }
    for (const [k, v] of Object.entries(rec)) {
      if (k.startsWith("$")) continue;
      visit(v, [...path, k]);
    }
  };
  visit(tokens, []);

  const resolve = (key: string, depth = 0): string => {
    const val = raw[key] ?? "";
    if (depth > 8) return val;
    const m = /^\{([^}]+)\}$/.exec(val.trim());
    return m ? resolve(m[1], depth + 1) : val;
  };
  const out: Record<string, string> = {};
  for (const key of Object.keys(raw)) out[key] = resolve(key);
  return out;
}

const SAFE_COLOR = /^(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|[a-zA-Z]{3,20})$/;
const SAFE_SIZE = /^\d+(?:\.\d+)?(?:px|rem|em|%|dp)$/;

function pick(map: Record<string, string>, keys: string[], fallback: string, check: RegExp): string {
  for (const k of keys) {
    const v = map[k]?.replace(/dp$/, "px");
    if (v && check.test(v)) return v;
  }
  return fallback;
}

function baseCss(resolved: Record<string, string>): string {
  const bg = pick(resolved, ["color.brand.neutral.0"], "#ffffff", SAFE_COLOR);
  const surface = pick(resolved, ["color.brand.neutral.100"], "#f4f5f7", SAFE_COLOR);
  const border = pick(resolved, ["color.brand.neutral.300"], "#dfe1e6", SAFE_COLOR);
  const muted = pick(resolved, ["color.brand.neutral.500"], "#6b778c", SAFE_COLOR);
  const ink = pick(resolved, ["color.brand.neutral.900"], "#172b4d", SAFE_COLOR);
  const primaryBg = pick(resolved, ["color.action.primary.default.bg", "color.brand.blue.500"], "#0052cc", SAFE_COLOR);
  const primaryFg = pick(resolved, ["color.action.primary.default.fg"], "#ffffff", SAFE_COLOR);
  const radiusMd = pick(resolved, ["radius.md"], "6px", SAFE_SIZE);
  const radiusPill = pick(resolved, ["radius.pill"], "999px", SAFE_SIZE);
  const spXs = pick(resolved, ["spacing.xs"], "6px", SAFE_SIZE);
  const spSm = pick(resolved, ["spacing.sm"], "8px", SAFE_SIZE);
  const spMd = pick(resolved, ["spacing.md"], "12px", SAFE_SIZE);
  const spLg = pick(resolved, ["spacing.lg"], "16px", SAFE_SIZE);
  const fsSm = pick(resolved, ["fontSize.sm"], "12px", SAFE_SIZE);
  const fsMd = pick(resolved, ["fontSize.md"], "14px", SAFE_SIZE);
  const fsLg = pick(resolved, ["fontSize.lg"], "18px", SAFE_SIZE);

  return `
    :root {
      --bg: ${bg}; --surface: ${surface}; --border: ${border}; --muted: ${muted}; --ink: ${ink};
      --primary-bg: ${primaryBg}; --primary-fg: ${primaryFg};
      --r-md: ${radiusMd}; --r-pill: ${radiusPill};
      --sp-xs: ${spXs}; --sp-sm: ${spSm}; --sp-md: ${spMd}; --sp-lg: ${spLg};
      --fs-sm: ${fsSm}; --fs-md: ${fsMd}; --fs-lg: ${fsLg};
      --ok-bg: ${pick(resolved, ["color.status.success.bg"], "#f0fdf4", SAFE_COLOR)};
      --ok-fg: ${pick(resolved, ["color.status.success.fg"], "#15803d", SAFE_COLOR)};
      --info-bg: ${pick(resolved, ["color.status.primary.bg"], "#eff6ff", SAFE_COLOR)};
      --info-fg: ${pick(resolved, ["color.status.primary.fg"], "#1d4ed8", SAFE_COLOR)};
      --warn-bg: ${pick(resolved, ["color.status.warning.bg"], "#fffbeb", SAFE_COLOR)};
      --warn-fg: ${pick(resolved, ["color.status.warning.fg"], "#b45309", SAFE_COLOR)};
      --err-bg: ${pick(resolved, ["color.status.error.bg"], "#fef2f2", SAFE_COLOR)};
      --err-fg: ${pick(resolved, ["color.status.error.fg"], "#b91c1c", SAFE_COLOR)};
      --load-bg: ${pick(resolved, ["color.status.loading.bg"], "#f1f5f9", SAFE_COLOR)};
      --load-fg: ${pick(resolved, ["color.status.loading.fg"], "#475569", SAFE_COLOR)};
    }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 14px; font: var(--fs-md)/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: var(--ink); background: var(--surface); }
    .canvas { background: var(--bg); border: 1px solid var(--border); border-radius: var(--r-md); padding: var(--sp-lg); display: grid; gap: var(--sp-md); }
    .stack { display: flex; flex-direction: column; gap: var(--sp-sm); }
    .stack.row { flex-direction: row; align-items: center; flex-wrap: wrap; }
    .card { border: 1px solid var(--border); border-radius: var(--r-md); padding: var(--sp-lg); background: var(--bg); display: grid; gap: var(--sp-sm); }
    .card.compact { padding: var(--sp-sm); }
    .card-title { font-weight: 600; font-size: var(--fs-lg); }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: var(--r-md); padding: var(--sp-sm) var(--sp-md); font: 600 var(--fs-md)/1.2 inherit; border: 1px solid transparent; cursor: default; }
    .btn.small { padding: var(--sp-xs) var(--sp-sm); font-size: var(--fs-sm); }
    .btn.large { padding: var(--sp-md) var(--sp-lg); font-size: var(--fs-lg); }
    .btn.primary { background: var(--primary-bg); color: var(--primary-fg); }
    .btn.secondary { background: var(--bg); color: var(--primary-bg); border-color: var(--primary-bg); }
    .btn.tertiary { background: transparent; color: var(--primary-bg); }
    .btn.disabled { opacity: 0.45; }
    .field { display: grid; gap: 4px; }
    .field label { font-size: var(--fs-sm); font-weight: 600; color: var(--ink); }
    .control { border: 1px solid var(--border); border-radius: var(--r-md); padding: var(--sp-xs) var(--sp-sm); font-size: var(--fs-md); background: var(--bg); color: var(--ink); min-height: 34px; display: flex; align-items: center; justify-content: space-between; }
    .control.disabled { background: var(--surface); color: var(--muted); }
    .control.error { border-color: var(--err-fg); }
    .hint { font-size: var(--fs-sm); color: var(--err-fg); }
    .check { display: inline-flex; align-items: center; gap: 8px; font-size: var(--fs-md); }
    .check-box { width: 16px; height: 16px; border-radius: 4px; border: 1.5px solid var(--border); display: inline-grid; place-items: center; font-size: 11px; background: var(--bg); }
    .check-box.on { background: var(--primary-bg); border-color: var(--primary-bg); color: var(--primary-fg); }
    .avatar { width: 38px; height: 38px; border-radius: 50%; background: var(--info-bg); color: var(--info-fg); display: inline-grid; place-items: center; font-weight: 700; font-size: var(--fs-sm); border: 1px solid var(--border); }
    .pill { display: inline-flex; align-items: center; gap: 5px; border-radius: var(--r-pill); padding: 2px 10px; font-size: var(--fs-sm); font-weight: 600; background: var(--surface); color: var(--ink); }
    .pill.info, .pill.primary, .pill.normal { background: var(--info-bg); color: var(--info-fg); }
    .pill.success { background: var(--ok-bg); color: var(--ok-fg); }
    .pill.warning, .pill.soon { background: var(--warn-bg); color: var(--warn-fg); }
    .pill.error, .pill.expired { background: var(--err-bg); color: var(--err-fg); }
    .pill.loading { background: var(--load-bg); color: var(--load-fg); }
    .text { margin: 0; }
    .text.heading { font-size: var(--fs-lg); font-weight: 700; }
    .text.muted, .text.caption { font-size: var(--fs-sm); color: var(--muted); }
    .generic { border: 1px dashed var(--border); border-radius: var(--r-md); padding: 8px 10px; background: var(--surface); font-size: var(--fs-sm); }
    .generic strong { display: block; margin-bottom: 2px; }
    .grid { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .cell { display: grid; gap: 4px; justify-items: start; }
    .meta { font-size: 11px; color: var(--muted); font-family: ui-monospace, monospace; }
    .section-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 0 0 6px; }
  `;
}

function docWrap(title: string, css: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${css}</style></head><body><div class="canvas">${body}</div></body></html>`;
}

function initialsOf(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

function renderNode(node: UsageNode | string | unknown): string {
  if (typeof node === "string") return escapeHtml(node);
  if (!node || typeof node !== "object") return "";
  const n = node as UsageNode;
  const props = (n.props ?? {}) as Record<string, unknown>;
  const childrenArr = Array.isArray(n.children) ? n.children : n.children !== undefined ? [n.children] : [];
  const inner = childrenArr.map((c) => renderNode(c)).join("");

  switch (n.component) {
    case "Button": {
      const variant = ["primary", "secondary", "tertiary"].includes(String(props.variant)) ? String(props.variant) : "primary";
      const size = ["small", "medium", "large"].includes(String(props.size)) ? String(props.size) : "medium";
      const disabled = Boolean(props.disabled || props.loading);
      const label = props.loading ? "Loading…" : inner || "Button";
      return `<button type="button" class="btn ${variant} ${size}${disabled ? " disabled" : ""}" disabled>${label}</button>`;
    }
    case "Input": {
      const label = escapeHtml(props.label ?? "Input");
      const val = escapeHtml(props.value ?? (props.type === "email" ? "alex@example.com" : "Enter text…"));
      const err = props.error ? `<span class="hint">${escapeHtml(props.error)}</span>` : "";
      const cls = `control${props.disabled ? " disabled" : ""}${props.error ? " error" : ""}`;
      return `<div class="field"><label>${label}</label><div class="${cls}"><span>${val}</span></div>${err}</div>`;
    }
    case "Select": {
      const label = escapeHtml(props.label ?? "Select");
      const firstOpt = typeof props.options === "string" ? props.options.split(",")[0]?.trim() : "";
      const val = escapeHtml(props.value ?? firstOpt ?? "Select…");
      return `<div class="field"><label>${label}</label><div class="control${props.disabled ? " disabled" : ""}"><span>${val}</span><span>▾</span></div></div>`;
    }
    case "Checkbox": {
      const checked = Boolean(props.checked);
      return `<div class="check"><span class="check-box${checked ? " on" : ""}">${checked ? "✓" : ""}</span><span>${escapeHtml(props.label ?? inner ?? "Option")}</span></div>`;
    }
    case "Avatar":
      return `<span class="avatar" title="${escapeHtml(props.name ?? "User")}">${escapeHtml(initialsOf(String(props.name ?? "User")))}</span>`;
    case "Badge": {
      const tone = escapeHtml(props.tone ?? "neutral");
      return `<span class="pill ${tone}">${escapeHtml(props.label ?? inner ?? "Badge")}</span>`;
    }
    case "StatusIndicator": {
      const variant = escapeHtml(props.variant ?? "primary");
      const label = inner || escapeHtml(props.label ?? String(props.variant ?? "Status"));
      return `<span class="pill ${variant}">● ${label}</span>`;
    }
    case "Text": {
      const role = escapeHtml(props.variant ?? props.size ?? "");
      return `<p class="text ${role}">${inner || escapeHtml(props.children ?? "Text")}</p>`;
    }
    case "Stack": {
      const dir = String(props.direction ?? "column");
      return `<div class="stack${dir === "row" || dir === "horizontal" ? " row" : ""}">${inner}</div>`;
    }
    case "Card": {
      const compact = props.padding === "compact" ? " compact" : "";
      const title = props.title ? `<div class="card-title">${escapeHtml(props.title)}</div>` : "";
      return `<div class="card${compact}">${title}${inner}</div>`;
    }
    default: {
      const summary = Object.entries(props)
        .slice(0, 4)
        .map(([k, v]) => `${escapeHtml(k)}=${escapeHtml(typeof v === "object" ? JSON.stringify(v) : v)}`)
        .join(" ");
      return `<div class="generic"><strong>${escapeHtml(n.component ?? "Component")}</strong>${summary ? `<span class="meta">${summary}</span>` : ""}${inner ? `<div style="margin-top:6px">${inner}</div>` : ""}</div>`;
    }
  }
}

/** Builds a sandboxed HTML preview for a verified UsageNode tree. */
export function buildTreePreviewHtml(tree: UsageNode, tokens?: TokenTree): string {
  const resolved = resolveTokens(tokens ?? {});
  return docWrap("Component tree preview", baseCss(resolved), renderNode(tree));
}

/** Builds a sandboxed HTML specimen sheet for a proposed component spec. */
export function buildSpecPreviewHtml(spec: Record<string, unknown>, tokens?: TokenTree): string {
  const resolved = resolveTokens(tokens ?? {});
  const name = typeof spec.name === "string" && spec.name ? spec.name : "NewComponent";
  const states = Array.isArray(spec.states) ? spec.states.filter((s): s is string => typeof s === "string") : ["default"];
  const props = Array.isArray(spec.props) ? (spec.props as { name?: string; type?: string; values?: unknown[] }[]) : [];
  const enumProps = props.filter((p) => Array.isArray(p.values) && p.values.length > 0);
  const parts: string[] = [];

  if (enumProps.length > 0) {
    for (const p of enumProps.slice(0, 3)) {
      const cells = (p.values ?? []).slice(0, 8).map((val) => {
        const v = String(val);
        const cls = escapeHtml(v.toLowerCase());
        return `<div class="cell"><span class="pill ${cls}">${escapeHtml(name)} · ${escapeHtml(v)}</span><span class="meta">${escapeHtml(p.name)}="${escapeHtml(v)}"</span></div>`;
      }).join("");
      parts.push(`<div><div class="section-title">Variants: ${escapeHtml(p.name)}</div><div class="grid">${cells}</div></div>`);
    }
  }

  const stateCells = states.slice(0, 8).map((state) => {
    const cls = escapeHtml(state.toLowerCase());
    return `<div class="cell"><span class="pill ${cls}">${escapeHtml(name)}</span><span class="meta">state="${escapeHtml(state)}"</span></div>`;
  }).join("");
  parts.push(`<div><div class="section-title">States</div><div class="grid">${stateCells}</div></div>`);

  if (Array.isArray(spec.examples) && spec.examples.length > 0) {
    const exCells = (spec.examples as { name?: string; props?: Record<string, unknown> }[]).slice(0, 6).map((ex) => {
      const label = typeof ex.props?.label === "string" ? ex.props.label : ex.name ?? name;
      const tone = typeof ex.props?.urgency === "string" ? ex.props.urgency : typeof ex.props?.tone === "string" ? ex.props.tone : typeof ex.props?.variant === "string" ? ex.props.variant : "normal";
      return `<div class="cell"><span class="pill ${escapeHtml(tone)}">${escapeHtml(label)}</span><span class="meta">${escapeHtml(ex.name ?? "Example")}</span></div>`;
    }).join("");
    parts.push(`<div><div class="section-title">Spec examples</div><div class="grid">${exCells}</div></div>`);
  }

  return docWrap(`${name} preview`, baseCss(resolved), parts.join(""));
}
