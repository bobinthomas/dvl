import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();
const LLM_SDKS = ["@anthropic-ai/sdk", "openai"];

/** PRD non-goal: nothing in the CLI, Action or MCP server calls a model. The Studio (apps/studio) is a separate client. */
describe("no model SDK in the tool's own packages", () => {
  it("no package under packages/ depends on an LLM SDK", () => {
    const manifests = execFileSync("git", ["ls-files", "packages/**/package.json", "packages/*/package.json"], {
      cwd: ROOT,
      encoding: "utf-8",
    })
      .split("\n")
      .filter(Boolean);
    expect(manifests.length).toBeGreaterThan(0);
    const offenders = manifests.flatMap((m) => {
      const pkg = JSON.parse(readFileSync(join(ROOT, m), "utf-8"));
      const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
      return LLM_SDKS.filter((sdk) => sdk in deps).map((sdk) => `${m}: ${sdk}`);
    });
    expect(offenders).toEqual([]);
  });
});
