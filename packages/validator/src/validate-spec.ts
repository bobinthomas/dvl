import { ruleId } from "@dvl/core/brand";
import type { TokenTree } from "@dvl/core/tokens";
import type { RuleFinding, ValidationIssue, ValidationResult } from "./issue.js";
import { checkSchemaConformance } from "./rules/schema-conformance.js";
import { checkRawValues } from "./rules/raw-values.js";
import { checkTokenReferencesResolve } from "./rules/token-refs.js";
import { checkExamplesAreLegal } from "./rules/examples.js";
import { checkContrastMeetsAA } from "./rules/contrast.js";

/** The spec rules that exist today. S006 to S010 arrive in v0.3. */
export const SPEC_RULES = {
  schema: ruleId("S", 1),
  rawValues: ruleId("S", 2),
  tokenRefs: ruleId("S", 3),
  examples: ruleId("S", 4),
  contrast: ruleId("S", 5),
} as const;

function tag(rule: string, issues: RuleFinding[]): ValidationIssue[] {
  return issues.map((issue) => ({ rule, severity: "error" as const, ...issue }));
}

/**
 * Runs every spec rule against an already-parsed spec. Pure: no file system,
 * so it runs anywhere, including a Worker. `file` is only used in the issues.
 */
export function validateSpec(raw: unknown, tokens: TokenTree, file: string): ValidationResult {
  const rawValueIssues = tag(SPEC_RULES.rawValues, checkRawValues(file, raw));
  const rawValuePointers = new Set(rawValueIssues.map((i) => i.pointer));

  const { issues: schemaIssues, parsed } = checkSchemaConformance(file, raw);
  const dedupedSchemaIssues = tag(SPEC_RULES.schema, schemaIssues.filter((i) => !rawValuePointers.has(i.pointer)));

  const issues: ValidationIssue[] = [...rawValueIssues, ...dedupedSchemaIssues];

  if (parsed) {
    issues.push(...tag(SPEC_RULES.tokenRefs, checkTokenReferencesResolve(file, parsed, tokens)));
    issues.push(...tag(SPEC_RULES.examples, checkExamplesAreLegal(file, parsed)));
    issues.push(...tag(SPEC_RULES.contrast, checkContrastMeetsAA(file, parsed, tokens)));
  }

  return { file, valid: issues.length === 0, issues };
}
