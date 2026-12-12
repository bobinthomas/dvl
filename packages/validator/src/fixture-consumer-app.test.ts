import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findSpecFiles, loadProjectConfig, ruleId } from "@dvl/core";
import { validateSpecFile } from "./index.js";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();
const APP = join(ROOT, "fixtures", "consumer-app");

/**
 * FR-REPO-10. The full acceptance (the app's report lists exactly the planted
 * violations) needs `check code`, which lands in v0.3 as FR-CHK-01. Until then
 * this proves the fixture itself is sound.
 */
describe("FR-REPO-10 consumer app fixture", () => {
  it("has a config and a contract that validate", () => {
    const { componentsDir, tokensPath } = loadProjectConfig(APP);
    const specs = findSpecFiles(componentsDir);
    expect(specs.length).toBeGreaterThan(0);
    for (const spec of specs) expect(validateSpecFile(spec, tokensPath).issues).toEqual([]);
  });

  it("plants exactly one violation per code rule C001 to C007, one file each", () => {
    const expected = JSON.parse(readFileSync(join(APP, "expected.json"), "utf-8")) as {
      issues: { rule: string; file: string }[];
    };
    const rules = Array.from({ length: 7 }, (_, i) => ruleId("C", i + 1));
    expect(expected.issues.map((i) => i.rule)).toEqual(rules);
    const files = readdirSync(join(APP, "src", "violations")).sort();
    expect(expected.issues.map((i) => i.file.split("/").pop())).toEqual(files);
  });
});
