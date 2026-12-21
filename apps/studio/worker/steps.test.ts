import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { ruleId } from "@dvl/core/brand";
import { demoContract } from "../fixtures/contract.js";
import { isError, type Need, type MatchOutcome, type ValidationIssue } from "../src/core/types.js";
import { runWithReferee, type ModelClient, type ModelRequest } from "./model.js";
import { breakdown, match, propose, verify, flatToTree, type FlatTree } from "./steps.js";

const contract = demoContract();
const usage = { inputTokens: 100, outputTokens: 20 };

/** Returns the given outputs in order and records every request it was sent. */
function fakeModel(outputs: unknown[]): ModelClient & { requests: ModelRequest<unknown>[] } {
  const requests: ModelRequest<unknown>[] = [];
  return {
    requests,
    async parse<T>(req: ModelRequest<T>) {
      requests.push(req as ModelRequest<unknown>);
      const next = outputs.shift();
      if (next && typeof next === "object" && "error" in next) return next as { error: string };
      return { output: next as T, usage };
    },
  };
}

const need: Need = { id: "n1", title: "Save", description: "Save the settings", content: ["Save"], behaviours: ["submits the form"] };
const reuse: MatchOutcome = { needId: "n1", kind: "reuse", components: ["Button"], rationale: "primary action" };

const flat = (props: { name: string; value: string; kind: "string" | "number" | "boolean" }[]): FlatTree => ({
  nodes: [{ key: "root", parent: null, component: "Button", props, text: "Save" }],
});
const clean = flat([
  { name: "variant", value: "primary", kind: "string" },
  { name: "onPress", value: "save", kind: "string" },
]);
const withTone = flat([
  { name: "variant", value: "primary", kind: "string" },
  { name: "onPress", value: "save", kind: "string" },
  { name: "tone", value: "loud", kind: "string" },
]);

describe("FR-STU-04 step handlers", () => {
  it("breakdown returns the model's needs with usage", async () => {
    const model = fakeModel([{ needs: [need] }]);
    const r = await breakdown(model, contract, { request: "A settings page with a save button" });
    if (isError(r)) throw new Error(r.error);
    expect(r.proposal).toEqual([need]);
    expect(r.usage).toEqual(usage);
    expect(model.requests[0].user).toContain("A settings page with a save button");
  });

  it("verify retries with findings and stops when clean", async () => {
    const model = fakeModel([withTone, clean]);
    const r = await verify(model, contract, { need, match: reuse });
    if (isError(r)) throw new Error(r.error);
    expect(r.attempts).toHaveLength(2);
    expect(r.attempts[0].findings.map((f) => f.rule)).toEqual([ruleId("C", 2)]);
    expect(r.findings).toEqual([]);
    expect(r.proposal).toEqual({ component: "Button", props: { variant: "primary", onPress: "save" }, children: ["Save"] });
    expect(model.requests[1].user).toContain(ruleId("C", 2));
    expect(r.usage).toEqual({ inputTokens: 200, outputTokens: 40 });
  });

  it("verify gives up after 3 attempts and returns the last findings", async () => {
    const model = fakeModel([withTone, withTone, withTone, clean]);
    const r = await verify(model, contract, { need, match: reuse });
    if (isError(r)) throw new Error(r.error);
    expect(r.attempts).toHaveLength(3);
    expect(r.findings.map((f) => f.rule)).toEqual([ruleId("C", 2)]);
    expect(model.requests).toHaveLength(3);
  });

  it("propose flags an id collision with an existing component", async () => {
    const button = contract.specs.find((s) => s.id === "button")!;
    const model = fakeModel([{ specJson: JSON.stringify(button) }, { specJson: JSON.stringify(button) }, { specJson: JSON.stringify(button) }]);
    const r = await propose(model, contract, { need });
    if (isError(r)) throw new Error(r.error);
    expect(r.findings).toContainEqual(expect.objectContaining({ rule: ruleId("S", 1), pointer: "/id" }));
  });

  it("propose reports unparseable JSON as a finding, not a crash", async () => {
    const model = fakeModel([{ specJson: "{not json" }, { specJson: "{not json" }, { specJson: "{not json" }]);
    const r = await propose(model, contract, { need });
    if (isError(r)) throw new Error(r.error);
    expect(r.findings[0]).toEqual(expect.objectContaining({ rule: ruleId("S", 1), pointer: "/" }));
  });

  it("match flags a reuse of a component that is not in the design system", async () => {
    const bad: MatchOutcome = { needId: "n1", kind: "reuse", components: ["DatePicker"], rationale: "x" };
    const model = fakeModel([{ matches: [bad] }, { matches: [bad] }, { matches: [bad] }]);
    const r = await match(model, contract, { needs: [need] });
    if (isError(r)) throw new Error(r.error);
    expect(r.findings[0]).toEqual(expect.objectContaining({ rule: ruleId("C", 1), pointer: "/0/components/0" }));
  });

  it("match includes the deterministic search candidates in the prompt", async () => {
    const model = fakeModel([{ matches: [reuse] }]);
    await match(model, contract, { needs: [need] });
    expect(model.requests[0].user).toContain("Button");
  });

  it("a model error becomes { error } and never throws", async () => {
    const model = fakeModel([{ error: "The model declined this request (refusal)." }]);
    const r = await breakdown(model, contract, { request: "x" });
    expect(r).toEqual({ error: "The model declined this request (refusal)." });
  });

  it("the reviewer's note reaches the prompt", async () => {
    const model = fakeModel([{ needs: [need] }]);
    await breakdown(model, contract, { request: "x", note: "split the header into two needs" });
    expect(model.requests[0].user).toContain("split the header into two needs");
  });
});

describe("the referee loop that lets a failed attempt repair itself", () => {
  const issue = (rule: string, severity: ValidationIssue["severity"] = "error"): ValidationIssue => ({
    rule,
    severity,
    file: "proposal",
    pointer: "/",
    message: `bad ${rule}`,
    fix: `fix ${rule}`,
  });

  it("feeds the error findings back to the model and stops as soon as an attempt is clean", async () => {
    const model = fakeModel([{ ok: 1 }, { ok: 2 }]);
    const r = await runWithReferee<{ ok: number }, number>(
      model,
      (feedback) => ({ system: "s", user: feedback.length ? `retry: ${feedback.map((f) => f.rule).join(",")}` : "first", schema: z.any() }),
      (raw) => ({ proposal: raw.ok, findings: raw.ok === 1 ? [issue(ruleId("C", 2))] : [] })
    );
    if (isError(r)) throw new Error(r.error);
    expect(r.proposal).toBe(2);
    expect(r.attempts).toHaveLength(2);
    expect(r.findings).toEqual([]);
    expect(r.usage).toEqual({ inputTokens: 200, outputTokens: 40 });
    expect(model.requests.map((q) => q.user)).toEqual(["first", `retry: ${ruleId("C", 2)}`]);
  });

  it("stops at the limit and returns the last proposal with its findings", async () => {
    const model = fakeModel([{ ok: 1 }, { ok: 2 }, { ok: 3 }, { ok: 4 }]);
    const r = await runWithReferee<{ ok: number }, number>(
      model,
      () => ({ system: "s", user: "u", schema: z.any() }),
      (raw) => ({ proposal: raw.ok, findings: [issue(ruleId("C", 2))] }),
      2
    );
    if (isError(r)) throw new Error(r.error);
    expect(r.attempts).toHaveLength(2);
    expect(r.proposal).toBe(2);
    expect(r.findings.map((f) => f.rule)).toEqual([ruleId("C", 2)]);
    expect(model.requests).toHaveLength(2);
  });

  it("never retries for warnings alone", async () => {
    const model = fakeModel([{ ok: 1 }, { ok: 2 }]);
    const r = await runWithReferee<{ ok: number }, number>(
      model,
      () => ({ system: "s", user: "u", schema: z.any() }),
      (raw) => ({ proposal: raw.ok, findings: [issue(ruleId("C", 6), "warn")] })
    );
    if (isError(r)) throw new Error(r.error);
    expect(r.attempts).toHaveLength(1);
    expect(model.requests).toHaveLength(1);
    expect(r.findings[0].severity).toBe("warn");
  });

  it("stops at once when the model call itself fails", async () => {
    const model = fakeModel([{ error: "The model is rate limited." }, { ok: 2 }]);
    let checked = 0;
    const r = await runWithReferee<{ ok: number }, number>(
      model,
      () => ({ system: "s", user: "u", schema: z.any() }),
      (raw) => {
        checked += 1;
        return { proposal: raw.ok, findings: [] };
      }
    );
    expect(r).toEqual({ error: "The model is rate limited." });
    expect(checked).toBe(0);
    expect(model.requests).toHaveLength(1);
  });
});

describe("review fixes", () => {
  it("a model that throws becomes { error } and never escapes the step", async () => {
    const model: ModelClient = {
      async parse() {
        throw new Error("Failed to parse structured output");
      },
    };
    const r = await breakdown(model, contract, { request: "x" });
    expect(isError(r) && r.error).toMatch(/Failed to parse structured output/);
  });

  it("a parent cycle in the model's tree is a finding, not a stack overflow", async () => {
    const cyclic: FlatTree = {
      nodes: [
        { key: "a", parent: "b", component: "Button", props: [], text: null },
        { key: "b", parent: "a", component: "Button", props: [], text: null },
      ],
    };
    const model = fakeModel([cyclic, cyclic, cyclic]);
    const r = await verify(model, contract, { need, match: reuse });
    if (isError(r)) throw new Error(r.error);
    expect(r.findings.some((f) => /cycle|root/i.test(f.message))).toBe(true);
  });
});

describe("flatToTree", () => {
  it("does not recurse forever on a self-parented node", () => {
    expect(() => flatToTree({ nodes: [{ key: "a", parent: "a", component: "Button", props: [], text: null }] })).not.toThrow();
  });

  it("builds nested children in order and types prop values", () => {
    const tree = flatToTree({
      nodes: [
        { key: "s", parent: null, component: "Stack", props: [{ name: "gap", value: "medium", kind: "string" }], text: null },
        { key: "c", parent: "s", component: "Checkbox", props: [{ name: "checked", value: "true", kind: "boolean" }], text: null },
        { key: "b", parent: "s", component: "Button", props: [], text: "Save" },
      ],
    });
    expect(tree).toEqual({
      component: "Stack",
      props: { gap: "medium" },
      children: [{ component: "Checkbox", props: { checked: true } }, { component: "Button", props: {}, children: ["Save"] }],
    });
  });
});
