import { z } from "zod/v4";
import { ruleId } from "@dvl/core/brand";
import { checkUsageTree, toPointer, validateSpec, type UsageNode } from "@dvl/validator";
import { searchComponents } from "../src/core/search.js";
import type { Contract, MatchOutcome, Need, StepResult, ValidationIssue } from "../src/core/types.js";
import { runWithReferee, type ModelClient, type ModelRequest } from "./model.js";
import { feedbackBlock, noteBlock, systemPrompt } from "./prompts.js";

// ---- Schemas the model answers in. Flat shapes: structured output handles these reliably. ----

const NeedSchema = z.object({
  id: z.string().describe("short kebab-case id, unique in this list"),
  title: z.string(),
  description: z.string(),
  content: z.array(z.string()).describe("the text or data this piece shows"),
  behaviours: z.array(z.string()).describe("what it does, and its states"),
});
const NeedsSchema = z.object({ needs: z.array(NeedSchema) });

const MatchSchema = z.object({
  needId: z.string(),
  kind: z.enum(["reuse", "compose", "gap"]),
  components: z.array(z.string()).describe("component names (PascalCase) from the design system; empty for a gap"),
  rationale: z.string(),
});
const MatchesSchema = z.object({ matches: z.array(MatchSchema) });

const FlatPropSchema = z.object({ name: z.string(), value: z.string(), kind: z.enum(["string", "number", "boolean"]) });
const FlatNodeSchema = z.object({
  key: z.string(),
  parent: z.string().nullable().describe("key of the parent node; null for the single root"),
  component: z.string(),
  props: z.array(FlatPropSchema),
  text: z.string().nullable().describe("text content inside the element, if any"),
});
const FlatTreeSchema = z.object({ nodes: z.array(FlatNodeSchema) });
export type FlatTree = z.infer<typeof FlatTreeSchema>;

const SpecDraftSchema = z.object({ specJson: z.string().describe("the complete component spec as a JSON document") });

// ---- Conversions ----

function propValue(p: z.infer<typeof FlatPropSchema>): string | number | boolean {
  if (p.kind === "boolean") return p.value === "true";
  if (p.kind === "number") return Number(p.value);
  return p.value;
}

/** The model's flat node list as a tree. Children keep the model's order; text goes after element children. */
export function flatToTree(flat: FlatTree): UsageNode {
  const build = (key: string): UsageNode => {
    const node = flat.nodes.find((n) => n.key === key)!;
    const children: (UsageNode | string)[] = flat.nodes.filter((n) => n.parent === key).map((n) => build(n.key));
    if (node.text) children.push(node.text);
    const out: UsageNode = { component: node.component, props: Object.fromEntries(node.props.map((p) => [p.name, propValue(p)])) };
    if (children.length > 0) out.children = children;
    return out;
  };
  const root = flat.nodes.find((n) => n.parent === null) ?? flat.nodes[0];
  return root ? build(root.key) : { component: "", props: {} };
}

function finding(rule: string, pointer: string, message: string, fix: string, file = "proposal"): ValidationIssue {
  return { rule, severity: "error", file, pointer, message, fix };
}

function needText(need: Need): string {
  return `${need.title}: ${need.description}\n  Shows: ${need.content.join("; ") || "-"}\n  Does: ${need.behaviours.join("; ") || "-"}`;
}

function request<T>(contract: Contract, user: string, schema: z.ZodType<T>): ModelRequest<T> {
  return { system: systemPrompt(contract.specs), user, schema };
}

// ---- Steps ----

export async function breakdown(model: ModelClient, contract: Contract, input: { request: string; note?: string }): Promise<StepResult<Need[]>> {
  return runWithReferee(
    model,
    () =>
      request(
        contract,
        `Break this product request into the separate pieces of UI it needs. One need per distinct piece a user sees or uses. Keep it to the request; don't add features.\n\nRequest:\n${input.request}${noteBlock(input.note)}`,
        NeedsSchema
      ),
    (raw) => ({ proposal: raw.needs, findings: [] })
  );
}

export async function match(model: ModelClient, contract: Contract, input: { needs: Need[]; note?: string }): Promise<StepResult<MatchOutcome[]>> {
  const names = new Set(contract.specs.map((s) => s.name));
  const candidates = input.needs
    .map((n) => {
      const hits = searchComponents(contract.specs, `${n.title} ${n.description} ${n.content.join(" ")} ${n.behaviours.join(" ")}`);
      return `- ${n.id}: ${needText(n)}\n  Search candidates: ${hits.map((h) => `${h.name} (${h.score})`).join(", ") || "none"}`;
    })
    .join("\n");
  return runWithReferee(
    model,
    (feedback) =>
      request(
        contract,
        `For each need, decide: "reuse" (one existing component), "compose" (several existing components together) or "gap" (nothing in the system can express it). The search candidates come from a deterministic keyword search; use them as hints, not answers. Return one match per need, in the same order.\n\nNeeds:\n${candidates}${noteBlock(input.note)}${feedbackBlock(feedback)}`,
        MatchesSchema
      ),
    (raw) => {
      const findings: ValidationIssue[] = [];
      raw.matches.forEach((m, i) => {
        m.components.forEach((c, j) => {
          if (!names.has(c)) {
            findings.push(finding(ruleId("C", 1), toPointer([i, "components", j]), `${c} is not a component in the design system`,
              m.kind === "reuse" || m.kind === "compose" ? `use one of [${[...names].sort().join(", ")}], or mark the need as a gap` : `remove ${c}`));
          }
        });
        if (m.kind !== "gap" && m.components.length === 0) {
          findings.push(finding(ruleId("C", 1), toPointer([i, "components"]), `a ${m.kind} needs at least one component`, `name the components, or mark the need as a gap`));
        }
      });
      return { proposal: raw.matches, findings };
    }
  );
}

export async function verify(
  model: ModelClient,
  contract: Contract,
  input: { need: Need; match: MatchOutcome; note?: string }
): Promise<StepResult<UsageNode>> {
  return runWithReferee(
    model,
    (feedback) =>
      request(
        contract,
        `Build this need from the design system as a tree of elements. Use ${input.match.components.join(", ")}${input.match.kind === "compose" ? " composed together" : ""}. Give every required prop a value; for function props, use a short handler name such as "onSave". Exactly one node has parent null.\n\nNeed:\n${needText(input.need)}\nWhy these components: ${input.match.rationale}${noteBlock(input.note)}${feedbackBlock(feedback)}`,
        FlatTreeSchema
      ),
    (raw) => {
      const tree = flatToTree(raw);
      return { proposal: tree, findings: checkUsageTree(contract.specs, tree, "proposal") };
    }
  );
}

export async function propose(model: ModelClient, contract: Contract, input: { need: Need; note?: string }): Promise<StepResult<unknown>> {
  const ids = new Set(contract.specs.map((s) => s.id));
  const example = contract.specs.find((s) => s.id === "badge") ?? contract.specs[0];
  return runWithReferee(
    model,
    (feedback) =>
      request(
        contract,
        `Nothing in the design system covers this need. Write a new component spec for it, in exactly the same format as the example spec below (schemaVersion 2, status "draft", version "1.0.0"). Bind styles only to token references in braces such as "{spacing.md}" or "{color.brand.neutral.900}"; never raw colours or sizes. Give it a new kebab-case id that is not already used. Every enum value must appear in at least one example.\n\nNeed:\n${needText(input.need)}\n\nExample spec:\n${JSON.stringify(example)}${noteBlock(input.note)}${feedbackBlock(feedback)}`,
        SpecDraftSchema
      ),
    (raw) => checkSpecDraft(raw.specJson, contract, ids)
  );
}

/** Used by propose and by the Worker's PR gate, so both judge a spec the same way. */
export function checkSpecDraft(specJson: string, contract: Contract, existingIds = new Set(contract.specs.map((s) => s.id))): { proposal: unknown; findings: ValidationIssue[] } {
  let spec: unknown;
  try {
    spec = JSON.parse(specJson);
  } catch (err) {
    return { proposal: specJson, findings: [finding(ruleId("S", 1), "/", `the spec is not valid JSON: ${(err as Error).message}`, "return one complete JSON document")] };
  }
  return { proposal: spec, findings: checkSpecObject(spec, contract, existingIds) };
}

export function checkSpecObject(spec: unknown, contract: Contract, existingIds = new Set(contract.specs.map((s) => s.id))): ValidationIssue[] {
  const id = (spec as { id?: unknown })?.id;
  const file = typeof id === "string" ? `components/${id}/spec.json` : "spec.json";
  const findings = validateSpec(spec, contract.tokens, file).issues;
  if (typeof id === "string" && existingIds.has(id)) {
    findings.unshift(finding(ruleId("S", 1), "/id", `"${id}" already exists in the design system`, "choose a new id, or reuse the existing component", file));
  }
  return findings;
}
