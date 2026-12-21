import type { FigmaFileNode, FigmaNode } from "./client.js";

/** What a reconciliation looks for: a component (set) by name, and the variant names it should contain. */
export interface ReconcileTarget {
  name: string;
  expectedVariants: string[];
}

export interface ReconciliationReport {
  ok: boolean;
  matched: string[];
  missing: string[];
  issues: string[];
}

function walk(node: FigmaNode, visit: (n: FigmaNode) => void): void {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}

/**
 * Case- and separator-insensitive: a request's PascalCase `name` (e.g.
 * "TimeSlotPicker") is expected to match however a designer naturally
 * named the Figma layer — "Time Slot Picker", "time-slot-picker",
 * "TIME_SLOT_PICKER" — not just an exact PascalCase string.
 */
function normalizeComponentName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findComponentNode(root: FigmaNode, name: string): FigmaNode | undefined {
  let found: FigmaNode | undefined;
  const target = normalizeComponentName(name);
  walk(root, (n) => {
    if (found) return;
    if ((n.type === "COMPONENT_SET" || n.type === "COMPONENT") && normalizeComponentName(n.name) === target) {
      found = n;
    }
  });
  return found;
}

function hasAnyBoundVariable(node: FigmaNode): boolean {
  let found = false;
  walk(node, (n) => {
    if (found) return;
    if (n.boundVariables && Object.keys(n.boundVariables).length > 0) found = true;
  });
  return found;
}

/**
 * Checks that a component set with the target's name exists, that each
 * expected variant is present, and that something under it is bound to a
 * variable rather than a raw value. `check figma` (v0.3) builds on this
 * with the spec's full legal-combination matrix.
 */
export function reconcileRequest(request: ReconcileTarget, file: FigmaFileNode): ReconciliationReport {
  const node = findComponentNode(file.document, request.name);
  if (!node) {
    return {
      ok: false,
      matched: [],
      missing: [...request.expectedVariants],
      issues: [`no component or component-set named "${request.name}" found in the Figma file`],
    };
  }

  // Normalized the same way as the component name: Figma's own variant
  // naming convention is "Property=Value" with spaces (e.g. "State=With
  // Timezone"), not the request's hyphenated "with-timezone" — normalizing
  // both sides makes the substring check match either style.
  const childNames = (node.children ?? []).map((c) => normalizeComponentName(c.name));
  const matched = request.expectedVariants.filter((v) =>
    childNames.some((childName) => childName.includes(normalizeComponentName(v)))
  );
  const missing = request.expectedVariants.filter((v) => !matched.includes(v));

  const issues: string[] = [];
  for (const m of missing) issues.push(`no variant matching "${m}" found under "${request.name}"`);
  if (!hasAnyBoundVariable(node)) {
    issues.push(
      `no Design Token variables are bound under "${request.name}" — fills/text styles should reference the shared variable library, not raw values`
    );
  }

  return { ok: missing.length === 0 && hasAnyBoundVariable(node), matched, missing, issues };
}
