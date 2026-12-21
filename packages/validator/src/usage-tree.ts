import { ruleId } from "@dvl/core/brand";
import { violatesInvalidCombination } from "@dvl/core/invalid-combinations";
import type { ComponentSpec } from "@dvl/core/schema";
import { toPointer, type Severity, type ValidationIssue } from "./issue.js";

/**
 * One element of a proposed UI: a component, its literal props, and its
 * children. It is what an agent proposes before any JSX exists, and the
 * element model `check code` reads out of JSX in v0.3, so both share
 * these rules.
 */
export interface UsageNode {
  component: string;
  props: Record<string, string | number | boolean>;
  children?: (UsageNode | string)[];
}

/** The code rules from PRD section 7, applied to one element at a time. C007 needs `style`, which trees don't carry. */
export const USAGE_RULES = {
  unknownComponent: ruleId("C", 1),
  undeclaredProp: ruleId("C", 2),
  illegalValue: ruleId("C", 3),
  illegalCombination: ruleId("C", 4),
  missingRequired: ruleId("C", 5),
  deprecated: ruleId("C", 6),
} as const;

/** Every element in `tree` checked against the contract; pointers are JSON pointers into the tree. */
export function checkUsageTree(specs: ComponentSpec[], tree: UsageNode, file: string): ValidationIssue[] {
  const byName = new Map(specs.map((s) => [s.name, s]));
  const issues: ValidationIssue[] = [];

  const visit = (node: UsageNode, path: (string | number)[]) => {
    const add = (rule: string, severity: Severity, at: (string | number)[], message: string, fix: string) =>
      issues.push({ rule, severity, file, pointer: toPointer([...path, ...at]), message, fix });

    const spec = byName.get(node.component);
    if (!spec) {
      add(USAGE_RULES.unknownComponent, "error", ["component"], `${node.component} is not a component in the design system`,
        `use one of [${[...byName.keys()].sort().join(", ")}], or propose a new component`);
    } else {
      checkElement(spec, node, add);
    }

    (node.children ?? []).forEach((child, i) => {
      if (typeof child !== "string") visit(child, [...path, "children", i]);
    });
  };

  visit(tree, []);
  return issues;
}

type Add = (rule: string, severity: Severity, at: (string | number)[], message: string, fix: string) => void;

function checkElement(spec: ComponentSpec, node: UsageNode, add: Add): void {
  const props = new Map(spec.props.map((p) => [p.name, p]));
  let allKnown = true;

  for (const [name, value] of Object.entries(node.props)) {
    const prop = props.get(name);
    if (!prop) {
      allKnown = false;
      add(USAGE_RULES.undeclaredProp, "error", ["props", name], `${name} is not a declared prop of ${spec.name}`,
        `use one of [${spec.props.map((p) => p.name).join(", ")}]`);
      continue;
    }
    if (prop.deprecated) {
      add(USAGE_RULES.deprecated, "warn", ["props", name], `${name} is deprecated since ${prop.deprecated.since}`,
        prop.deprecated.replacement ? `use ${prop.deprecated.replacement}` : `remove ${name}`);
    }
    if (prop.type === "enum" && prop.values) {
      const v = String(value);
      if (!prop.values.includes(v)) {
        allKnown = false;
        add(USAGE_RULES.illegalValue, "error", ["props", name], `${v} is not a value of ${name}`, `use one of [${prop.values.join(", ")}]`);
        continue;
      }
      const dep = prop.deprecatedValues?.[v];
      if (dep) {
        add(USAGE_RULES.deprecated, "warn", ["props", name], `${name} ${v} is deprecated since ${dep.since}`,
          dep.replacement ? `use ${dep.replacement}` : `use another value of ${name}`);
      }
    }
  }

  if (allKnown) {
    const combo: Record<string, string> = {};
    for (const [k, v] of Object.entries(node.props)) combo[k] = String(v);
    const forbidden = violatesInvalidCombination(combo, spec.invalidCombinations);
    if (forbidden) {
      add(USAGE_RULES.illegalCombination, "error", ["props"],
        `${Object.entries(forbidden).map(([k, v]) => `${k}=${v}`).join(" with ")} is an invalid combination for ${spec.name}`,
        `change one of [${Object.keys(forbidden).join(", ")}]`);
    }
  }

  const missing = spec.props.filter((p) => p.required && p.type !== "node" && !(p.name in node.props));
  if (missing.length > 0) {
    add(USAGE_RULES.missingRequired, "error", ["props"], `required prop ${missing.map((p) => p.name).join(", ")} is missing on ${spec.name}`,
      `add ${missing.map((p) => p.name).join(", ")}`);
  }
}
