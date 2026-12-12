import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLI_COMMAND, PRODUCT_NAME, RULE_PREFIX, ruleId } from "./brand.js";

const REPO_ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();

/** Tracked source files under packages/ and apps/, excluding generated output. */
function sourceFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "--", "packages/*/src/*", "packages/**/src/**", "apps/**/src/**"], {
    cwd: REPO_ROOT,
    encoding: "utf-8",
  });
  return [...new Set(out.split("\n").filter((f) => /\.(ts|tsx|mts|js|mjs|html|css)$/.test(f)))];
}

describe("FR-REPO-11 working name lives in one module", () => {
  it("builds rule IDs from the prefix", () => {
    expect(ruleId("S", 1)).toBe(`${RULE_PREFIX}-S001`);
  });

  it("names the working name nowhere in source outside brand.ts, except the npm scope", () => {
    const names = [...new Set([PRODUCT_NAME, CLI_COMMAND, RULE_PREFIX])];
    const pattern = new RegExp(`\\b(${names.join("|")})\\b`, "i");
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      if (file.endsWith("core/src/brand.ts") || file.endsWith("core/src/brand.test.ts")) continue;
      const text = readFileSync(join(REPO_ROOT, file), "utf-8");
      text.split("\n").forEach((line, i) => {
        // The npm scope in import specifiers is renamed with the manifests.
        const withoutScope = line.replace(new RegExp(`@${PRODUCT_NAME}/[\\w-]+`, "g"), "");
        if (pattern.test(withoutScope)) offenders.push(`${file}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
