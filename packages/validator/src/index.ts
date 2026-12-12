import { readFileSync } from "node:fs";
import { loadTokens, ruleId } from "@dvl/core";
import type { RuleFinding, ValidationIssue, ValidationResult } from "./issue.js";
import { checkSchemaConformance } from "./rules/schema-conformance.js";
import { checkRawValues } from "./rules/raw-values.js";
import { checkTokenReferencesResolve } from "./rules/token-refs.js";
import { checkExamplesAreLegal } from "./rules/examples.js";
import { checkContrastMeetsAA } from "./rules/contrast.js";

export * from "./issue.js";
export { formatResult, formatResultsJson } from "./format.js";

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
 * Runs every validation rule against one spec file. This is the gate: if
 * any rule fails, nothing downstream generates. Every issue names the
 * file, a JSON pointer into the spec, and what to do about it.
 */
export function validateSpecFile(specPath: string, tokensPath: string): ValidationResult {
  const raw: unknown = JSON.parse(readFileSync(specPath, "utf-8"));
  const tokens = loadTokens(tokensPath);

  const rawValueIssues = tag(SPEC_RULES.rawValues, checkRawValues(specPath, raw));
  const rawValuePointers = new Set(rawValueIssues.map((i) => i.pointer));

  const { issues: schemaIssues, parsed } = checkSchemaConformance(specPath, raw);
  const dedupedSchemaIssues = tag(SPEC_RULES.schema, schemaIssues.filter((i) => !rawValuePointers.has(i.pointer)));

  const issues: ValidationIssue[] = [...rawValueIssues, ...dedupedSchemaIssues];

  if (parsed) {
    issues.push(...tag(SPEC_RULES.tokenRefs, checkTokenReferencesResolve(specPath, parsed, tokens)));
    issues.push(...tag(SPEC_RULES.examples, checkExamplesAreLegal(specPath, parsed)));
    issues.push(...tag(SPEC_RULES.contrast, checkContrastMeetsAA(specPath, parsed, tokens)));
  }

  return { file: specPath, valid: issues.length === 0, issues };
}
