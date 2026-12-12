import type { UsageNode } from "@dvl/validator";

function attr(name: string, value: string | number | boolean): string {
  return typeof value === "string" ? `${name}=${JSON.stringify(value)}` : `${name}={${String(value)}}`;
}

/**
 * JSX for an approved tree, printed by code rather than written by the model,
 * so what the person approved is exactly what they get. Props are sorted
 * alphabetically; output is LF-only.
 */
export function printJsx(node: UsageNode, indent = ""): string {
  const attrs = Object.keys(node.props)
    .sort()
    .map((k) => attr(k, node.props[k]));
  const open = [node.component, ...attrs].join(" ");
  const children = node.children ?? [];
  if (children.length === 0) return `${indent}<${open} />`;
  const inner = children.map((c) => (typeof c === "string" ? `${indent}  ${c}` : printJsx(c, `${indent}  `)));
  return [`${indent}<${open}>`, ...inner, `${indent}</${node.component}>`].join("\n");
}
