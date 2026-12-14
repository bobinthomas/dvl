import { ruleId } from "@dvl/core/brand";
import { toPointer, validateSpec } from "@dvl/validator/browser";
import type { ComponentSpec } from "@dvl/core/schema";
import type { Contract, MatchOutcome, ValidationIssue } from "./types.js";

export function finding(rule: string, pointer: string, message: string, fix: string, file = "proposal"): ValidationIssue {
  return { rule, severity: "error", file, pointer, message, fix };
}

/** Used by propose and by the Worker's PR gate, so both judge a spec the same way. */
export function checkSpecDraft(specJson: string, contract: Pick<Contract, "specs" | "tokens">, existingIds = new Set(contract.specs.map((s) => s.id))): { proposal: unknown; findings: ValidationIssue[] } {
  let spec: unknown;
  try {
    spec = JSON.parse(specJson);
  } catch (err) {
    return { proposal: specJson, findings: [finding(ruleId("S", 1), "/", `the spec is not valid JSON: ${(err as Error).message}`, "return one complete JSON document")] };
  }
  return { proposal: spec, findings: checkSpecObject(spec, contract, existingIds) };
}

/** The spec rules plus one Studio rule: a new component may not reuse an existing id. */
export function checkSpecObject(spec: unknown, contract: Pick<Contract, "specs" | "tokens">, existingIds = new Set(contract.specs.map((s) => s.id))): ValidationIssue[] {
  const id = (spec as { id?: unknown })?.id;
  const file = typeof id === "string" ? `components/${id}/spec.json` : "spec.json";
  const findings = validateSpec(spec, contract.tokens, file).issues;
  if (typeof id === "string" && existingIds.has(id)) {
    findings.unshift(finding(ruleId("S", 1), "/id", `"${id}" already exists in the design system`, "choose a new id, or reuse the existing component", file));
  }
  return findings;
}

/** Every component a reuse or compose names must exist; a reuse or compose must name at least one. */
export function checkMatches(matches: MatchOutcome[], specs: ComponentSpec[]): ValidationIssue[] {
  const names = new Set(specs.map((s) => s.name));
  const findings: ValidationIssue[] = [];
  matches.forEach((m, i) => {
    if (m.kind === "gap") return;
    m.components.forEach((c, j) => {
      if (!names.has(c)) {
        findings.push(finding(ruleId("C", 1), toPointer([i, "components", j]), `${c} is not a component in the design system`,
          `use one of [${[...names].sort().join(", ")}], or mark the need as a gap`));
      }
    });
    if (m.components.length === 0) {
      findings.push(finding(ruleId("C", 1), toPointer([i, "components"]), `a ${m.kind} needs at least one component`, "name the components, or mark the need as a gap"));
    }
  });
  return findings;
}
