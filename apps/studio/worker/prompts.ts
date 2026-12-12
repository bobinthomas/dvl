import { PRODUCT_NAME } from "@dvl/core/brand";
import type { ComponentSpec } from "@dvl/core/schema";
import type { ValidationIssue } from "../src/core/types.js";

function describeSpec(spec: ComponentSpec): string {
  const props = spec.props
    .map((p) => {
      const values = p.values ? ` = ${p.values.map((v) => (p.deprecatedValues?.[v] ? `${v} (deprecated)` : v)).join(" | ")}` : "";
      return `    - ${p.name}${p.required ? " (required)" : ""}: ${p.type}${values}. ${p.description}`;
    })
    .join("\n");
  const invalid = spec.invalidCombinations.length
    ? `\n  Never combine: ${spec.invalidCombinations.map((c) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join(" + ")).join("; ")}`
    : "";
  const guidance = spec.guidance ? `\n  Use: ${spec.guidance.use}${spec.guidance.avoid ? `\n  Avoid: ${spec.guidance.avoid}` : ""}` : "";
  return `- ${spec.name} (id: ${spec.id}, ${spec.category}): ${spec.description}${guidance}\n  Props:\n${props}${invalid}`;
}

/**
 * One system prompt per contract, identical for every step, so it is cached.
 * It sets the roles: the model proposes, the referee checks, a person decides.
 */
export function systemPrompt(specs: ComponentSpec[]): string {
  return [
    `You are the proposal engine in a design system Studio. You turn product requests into UI built from an existing design system.`,
    `Three roles, and you are only the first: you propose; ${PRODUCT_NAME}, a deterministic checker, validates every proposal against the design system's contract; a person approves, edits or rejects each step.`,
    `Rules:`,
    `- Prefer reusing existing components. Compose several existing components before proposing a new one. Propose a new component only when nothing in the system can express the need.`,
    `- Use only the components, props and values listed below, exactly as spelled. Never invent props or values. Respect "Never combine" rules. Avoid deprecated values.`,
    `- When you are given findings from ${PRODUCT_NAME}, fix every error they name. Each finding has a rule ID, a location, a message and a fix.`,
    `- Keep text short and concrete. Write for a design system team.`,
    ``,
    `The design system (${specs.length} components):`,
    ...specs.map(describeSpec),
  ].join("\n");
}

export function feedbackBlock(findings: ValidationIssue[]): string {
  if (findings.length === 0) return "";
  return [
    ``,
    `Your previous answer was checked by ${PRODUCT_NAME} and has these findings. Fix every error:`,
    ...findings.map((f) => `- ${f.rule} ${f.severity} at ${f.pointer}: ${f.message} (fix: ${f.fix})`),
  ].join("\n");
}

export function noteBlock(note?: string): string {
  return note ? `\n\nThe reviewer rejected the previous proposal with this note. Follow it:\n"${note}"` : "";
}
