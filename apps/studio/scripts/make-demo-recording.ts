/**
 * Writes fixtures/replay/demo-session.json by running the real step handlers
 * and the real checker against the demo contract, with a scripted model in
 * place of Claude. Every finding in the recording is genuine checker output.
 * A recording from a live session (?record=1, then Export recording) replaces it.
 *
 *   pnpm --filter @dvl/studio exec tsx scripts/make-demo-recording.ts
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { demoContract } from "../fixtures/contract.js";
import { isError, type MatchOutcome, type Need, type StepResult } from "../src/core/types.js";
import type { ModelClient, ModelRequest } from "../worker/model.js";
import { breakdown, match, propose, verify } from "../worker/steps.js";

const contract = { ...demoContract(), ref: "bobinthomas/dvl-demo@main" };
const TITLE = "Account settings";
const REQUEST =
  "Account settings page: the user's avatar and name at the top, name and email fields, a checkbox to get product updates by email, a badge showing their plan, a bar showing how much storage they've used, and a save button that shows a saving status.";

function scripted(outputs: unknown[]): ModelClient {
  return {
    async parse<T>(_req: ModelRequest<T>) {
      const output = outputs.shift();
      if (output === undefined) throw new Error("script ran out of outputs");
      return { output: output as T, usage: { inputTokens: 5200 + Math.round(Math.random() * 400), outputTokens: 300 + Math.round(Math.random() * 200) } };
    },
  };
}

const needs: Need[] = [
  { id: "profile-header", title: "Profile header", description: "The user's photo and full name at the top of the page", content: ["avatar", "full name"], behaviours: ["shows initials when there is no photo"] },
  { id: "name-field", title: "Name field", description: "Edit the user's display name", content: ["Name"], behaviours: ["required"] },
  { id: "email-field", title: "Email field", description: "Edit the user's email address", content: ["Email"], behaviours: ["shows an error for an invalid address"] },
  { id: "updates-optin", title: "Product updates opt-in", description: "Choose whether to get product updates by email", content: ["Email me about product updates"], behaviours: ["on or off"] },
  { id: "plan-badge", title: "Plan badge", description: "Shows the user's current plan", content: ["Pro"], behaviours: [] },
  { id: "storage-meter", title: "Storage usage", description: "A bar showing how much of the storage quota is used", content: ["7.2 GB of 10 GB"], behaviours: ["turns to a warning colour above 90%"] },
  { id: "save-action", title: "Save with status", description: "Save the settings and show progress while saving", content: ["Save", "Saving…", "Saved"], behaviours: ["disabled while saving", "shows success or error after"] },
];

const matches: MatchOutcome[] = [
  { needId: "profile-header", kind: "compose", components: ["Stack", "Avatar", "Text"], rationale: "Avatar for the photo or initials, Text as a heading for the name, in a horizontal Stack." },
  { needId: "name-field", kind: "reuse", components: ["Input"], rationale: "A single-line text field with a label." },
  { needId: "email-field", kind: "reuse", components: ["Input"], rationale: "Input with type email gives the email keyboard and an error slot." },
  { needId: "updates-optin", kind: "reuse", components: ["Checkbox"], rationale: "An independent yes/no choice." },
  { needId: "plan-badge", kind: "reuse", components: ["Badge"], rationale: "A short label for a category such as a plan name." },
  { needId: "storage-meter", kind: "gap", components: [], rationale: "Nothing in the system shows a quantity against a limit; StatusIndicator is for the state of an action, not a measure." },
  { needId: "save-action", kind: "compose", components: ["Stack", "Button", "StatusIndicator"], rationale: "A primary Button for the action next to a StatusIndicator for saving, saved or failed." },
];

type P = { name: string; value: string; kind: "string" | "number" | "boolean" };
const s = (name: string, value: string): P => ({ name, value, kind: "string" });
const node = (key: string, parent: string | null, component: string, props: P[], text: string | null = null) => ({ key, parent, component, props, text });

const trees: Record<string, unknown[]> = {
  "profile-header": [
    { nodes: [node("row", null, "Stack", [s("direction", "horizontal"), s("gap", "medium")]), node("avatar", "row", "Avatar", [s("name", "Ada Lovelace"), s("size", "large")]), node("name", "row", "Text", [s("variant", "title")], "Ada Lovelace")] },
    { nodes: [node("row", null, "Stack", [s("direction", "horizontal"), s("gap", "medium")]), node("avatar", "row", "Avatar", [s("name", "Ada Lovelace"), s("size", "large")]), node("name", "row", "Text", [s("variant", "heading")], "Ada Lovelace")] },
  ],
  "name-field": [{ nodes: [node("f", null, "Input", [s("label", "Name"), s("type", "text"), s("onChange", "setName")])] }],
  "email-field": [{ nodes: [node("f", null, "Input", [s("label", "Email"), s("type", "email"), s("onChange", "setEmail")])] }],
  "updates-optin": [{ nodes: [node("c", null, "Checkbox", [s("label", "Email me about product updates"), { name: "checked", value: "true", kind: "boolean" }, s("onChange", "setUpdates")])] }],
  "plan-badge": [{ nodes: [node("b", null, "Badge", [s("label", "Pro"), s("tone", "neutral")])] }],
  "save-action": [
    { nodes: [node("row", null, "Stack", [s("direction", "horizontal"), s("gap", "small")]), node("btn", "row", "Button", [s("variant", "primary"), s("size", "large"), s("onPress", "onSave"), s("tone", "brand")], "Save"), node("st", "row", "StatusIndicator", [s("variant", "saving")])] },
    { nodes: [node("row", null, "Stack", [s("direction", "horizontal"), s("gap", "small")]), node("btn", "row", "Button", [s("variant", "primary"), s("size", "medium"), s("onPress", "onSave")], "Save"), node("st", "row", "StatusIndicator", [s("variant", "loading")])] },
  ],
};

const meter = {
  schemaVersion: 2,
  id: "usage-meter",
  name: "UsageMeter",
  category: "data-display",
  status: "draft",
  version: "1.0.0",
  owner: "@ds-lead",
  description: "A horizontal bar that shows how much of a limit is used, such as storage or seats.",
  guidance: { use: "Use to show a quantity against a fixed limit: storage used, seats taken, API calls this month.", avoid: "Don't use for the progress of an action; use StatusIndicator." },
  anatomy: { root: "meter element", parts: [{ name: "track", description: "The full-width background bar.", optional: false }, { name: "fill", description: "The used portion.", optional: false }, { name: "label", description: "Text such as 7.2 GB of 10 GB.", optional: false }] },
  props: [
    { name: "value", type: "number", description: "Amount used.", required: true, platforms: ["react", "react-native"] },
    { name: "max", type: "number", description: "The limit.", required: true, platforms: ["react", "react-native"] },
    { name: "label", type: "string", description: "Text describing the amount, such as 7.2 GB of 10 GB.", required: true, platforms: ["react", "react-native"] },
    { name: "tone", type: "enum", values: ["normal", "warning"], default: "normal", description: "Colour of the fill.", required: false, platforms: ["react", "react-native"], valueGuidance: { normal: { use: "Below the warning threshold." }, warning: { use: "Close to the limit, such as above 90%." } } },
  ],
  states: ["default"],
  invalidCombinations: [],
  tokens: [
    { part: "track", when: {}, properties: { backgroundColor: "{color.brand.neutral.100}", borderRadius: "{radius.pill}" } },
    { part: "fill", when: { tone: "normal" }, properties: { backgroundColor: "{color.brand.blue.500}" } },
    { part: "fill", when: { tone: "warning" }, properties: { backgroundColor: "{color.status.warning.fg}" } },
    { part: "label", when: {}, properties: { color: "{color.brand.neutral.700}", fontSize: "{fontSize.sm}" } },
  ],
  accessibility: { role: "meter", keyboard: {}, aria: [{ attribute: "aria-valuenow", condition: "always, set to value" }, { attribute: "aria-valuemax", condition: "always, set to max" }], contrast: [], requirements: ["The label states the amount in words; colour is never the only signal."] },
  examples: [
    { name: "Normal", props: { value: 7.2, max: 10, label: "7.2 GB of 10 GB", tone: "normal" }, state: "default" },
    { name: "Warning", props: { value: 9.4, max: 10, label: "9.4 GB of 10 GB", tone: "warning" }, state: "default" },
  ],
  overrides: { imports: [] },
};
const meterDraft1 = { ...meter, tokens: [...meter.tokens.slice(0, 3), { part: "label", when: {}, properties: { color: "#42526E", fontSize: "{fontSize.sm}" } }] };

async function main() {
  const calls: { path: string; data: unknown }[] = [{ path: "contract", data: { specs: contract.specs, tokens: contract.tokens, ref: contract.ref } }];
  let used = 0;
  const rec = <T,>(path: string, r: StepResult<T>) => {
    if (isError(r)) throw new Error(`${path}: ${r.error}`);
    used += r.attempts.length;
    calls.push({ path, data: { ...r, calls: used } });
    return r;
  };

  rec("breakdown", await breakdown(scripted([{ needs }]), contract, { request: REQUEST }));
  rec("match", await match(scripted([{ matches }]), contract, { needs }));
  for (const m of matches) {
    const need = needs.find((n) => n.id === m.needId)!;
    if (m.kind === "gap") {
      const r = rec("propose", await propose(scripted([{ specJson: JSON.stringify(meterDraft1) }, { specJson: JSON.stringify(meter) }]), contract, { need }));
      if (r.findings.some((f) => f.severity === "error")) throw new Error(`propose still has errors: ${JSON.stringify(r.findings)}`);
    } else {
      const r = rec("verify", await verify(scripted([...trees[m.needId]]), contract, { need, match: m }));
      if (r.findings.some((f) => f.severity === "error")) throw new Error(`${m.needId} still has errors: ${JSON.stringify(r.findings)}`);
    }
  }
  calls.push({ path: "pr", data: { url: "https://github.com/bobinthomas/dvl-demo/pulls", branch: "studio/account-settings" } });

  const out = join(import.meta.dirname, "..", "fixtures", "replay");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "demo-session.json"), JSON.stringify({ title: TITLE, request: REQUEST, calls }, null, 2) + "\n");
  console.log(`wrote ${calls.length} recorded responses; ${used} model calls`);
  for (const c of calls) {
    const d = c.data as { attempts?: { findings: { rule: string }[] }[] };
    console.log(c.path, (d.attempts ?? []).map((a) => a.findings.map((f) => f.rule).join(",") || "clean").join(" -> "));
  }
}

void main();
