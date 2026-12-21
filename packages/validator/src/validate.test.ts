import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SPEC_RULES, formatResultsJson, validateSpec, validateSpecFile } from "./index.js";
import { loadTokens } from "@dvl/core";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();
const TOKENS = join(ROOT, "tokens", "tokens.json");
const BUTTON = JSON.parse(readFileSync(join(ROOT, "components", "button", "spec.json"), "utf-8"));
const dir = mkdtempSync(join(tmpdir(), "validator-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Spec = Record<string, any>;

function validate(mutate: (spec: Spec) => void) {
  const spec = structuredClone(BUTTON) as Spec;
  mutate(spec);
  const path = join(dir, `${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(path, JSON.stringify(spec));
  return validateSpecFile(path, TOKENS);
}

const BAD: Record<keyof typeof SPEC_RULES, (spec: Spec) => void> = {
  schema: (s) => delete s.owner,
  rawValues: (s) => {
    const binding = s.tokens[0];
    const key = Object.keys(binding.properties)[0];
    binding.properties[key] = "#ff0000";
  },
  tokenRefs: (s) => {
    const binding = s.tokens[0];
    const key = Object.keys(binding.properties)[0];
    binding.properties[key] = "{color.does.not.exist}";
  },
  examples: (s) => {
    s.examples[0].props = { ...s.examples[0].props, notAProp: "x" };
  },
  contrast: (s) => {
    s.accessibility.contrast[0].minRatio = 21;
  },
};

describe("FR-CLI-02 spec rules carry rule IDs", () => {
  it("the good fixture (Button) has no issues", () => {
    expect(validate(() => {}).issues).toEqual([]);
  });

  for (const [name, rule] of Object.entries(SPEC_RULES)) {
    it(`${rule} bad fixture yields exactly one ${rule} issue and nothing else`, () => {
      const { issues } = validate(BAD[name as keyof typeof SPEC_RULES]);
      expect(issues.map((i) => i.rule)).toEqual([rule]);
      expect(issues[0].severity).toBe("error");
    });
  }

  it("json output is sorted and summarised", () => {
    const result = validate(BAD.examples);
    const out = JSON.parse(formatResultsJson([result]));
    expect(out.summary).toEqual({ specs: 1, errors: 1, warnings: 0 });
    expect(out.results[0].issues[0].rule).toBe(SPEC_RULES.examples);
  });
});

describe("FR-STU-03 validateSpec is the pure core of validateSpecFile", () => {
  it("validateSpec equals validateSpecFile for the good spec and every bad fixture", () => {
    const tokens = loadTokens(TOKENS);
    const cases = [(_: Spec) => {}, ...Object.values(BAD)];
    for (const mutate of cases) {
      const fromFile = validate(mutate);
      const raw = JSON.parse(readFileSync(fromFile.file, "utf-8"));
      expect(validateSpec(raw, tokens, fromFile.file)).toEqual(fromFile);
    }
  });
});
