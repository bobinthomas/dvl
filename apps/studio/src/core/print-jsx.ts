import type { UsageNode } from "@dvl/validator";

/** Event-handler props: `onPress`, `onChange`, `onSave`. Their value is the function to call. */
const HANDLER = /^on[A-Z]/;
/** A path, call or index: `user.name`, `items[0]`, `save()`, `items.map(x => x.id)`. Needs a suffix, so `primary` stays a string. */
const EXPRESSION = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*|\[[^\]]+\]|\([^)]*\))+$/;
/** An arrow function: `() => setOpen(true)`, `name => save(name)`. */
const ARROW = /^(\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/;
/** Already an expression, in braces: `{user.name}`. */
const BRACED = /^\{([\s\S]+)\}$/;

/**
 * True when a string prop value is code, not text. It is code only if it is a path,
 * call, index, arrow function or braced expression, or if the prop is an event handler.
 * Everything else stays a quoted string, so text such as `Email me`, `1.0.0` and
 * `https://example.com` is never broken.
 */
function isExpressionProp(name: string, value: string): boolean {
  const braced = BRACED.exec(value);
  if (braced) return true;
  if (HANDLER.test(name) && /^[A-Za-z_$][\w$]*$/.test(value)) return true;
  return EXPRESSION.test(value) || ARROW.test(value);
}

function attr(name: string, value: string | number | boolean): string {
  if (typeof value !== "string") return `${name}={${String(value)}}`;
  const braced = BRACED.exec(value);
  if (braced) return `${name}={${braced[1].trim()}}`;
  if (isExpressionProp(name, value)) return `${name}={${value}}`;
  return `${name}=${JSON.stringify(value)}`;
}

/**
 * JSX for an approved tree, printed by code rather than written by the model,
 * so what the person approved is exactly what they get. Props are sorted
 * alphabetically; output is LF-only.
 *
 * A string prop is printed as an expression (`value={user.name}`) only when it
 * looks like code: a path, a call, an index, an arrow function, a braced
 * expression, or any value of an event-handler prop (`on*`). All other strings
 * are printed as quoted text.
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
