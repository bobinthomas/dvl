import type { ValidationResult } from "./issue.js";

export function formatResult(result: ValidationResult): string {
  if (result.valid) {
    return `PASS  ${result.file}`;
  }
  const lines = [`FAIL  ${result.file}`];
  for (const issue of result.issues) {
    lines.push(`  ${issue.rule} ${issue.severity}  ${issue.pointer}`);
    lines.push(`    ${issue.message}`);
    lines.push(`    fix: ${issue.fix}`);
  }
  return lines.join("\n");
}

/** Machine-readable output: one object per spec, issues in rule order, then pointer. */
export function formatResultsJson(results: ValidationResult[]): string {
  const sorted = results.map((r) => ({
    ...r,
    issues: [...r.issues].sort((a, b) => a.rule.localeCompare(b.rule) || a.pointer.localeCompare(b.pointer)),
  }));
  const errors = sorted.reduce((n, r) => n + r.issues.filter((i) => i.severity === "error").length, 0);
  const warnings = sorted.reduce((n, r) => n + r.issues.filter((i) => i.severity === "warn").length, 0);
  return JSON.stringify({ summary: { specs: sorted.length, errors, warnings }, results: sorted }, null, 2);
}
