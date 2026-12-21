import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { runValidate } from "./validate.js";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();

function capture(ids: string[]) {
  const lines: string[] = [];
  const ok = runValidate(ids, { cwd: ROOT, format: "json", write: (l) => lines.push(l) });
  return { ok, out: lines.length ? JSON.parse(lines.join("\n")) : undefined };
}

describe("FR-CLI-02 validate [ids...]", () => {
  it("validates several named specs in one call, with repo-relative forward-slash paths", () => {
    const { ok, out } = capture(["status-indicator", "button"]);
    expect(ok).toBe(true);
    expect(out.results.map((r: { file: string }) => r.file)).toEqual([
      "components/status-indicator/spec.json",
      "components/button/spec.json",
    ]);
  });

  it("validates every spec when no ids are given", () => {
    expect(capture([]).out.summary.specs).toBeGreaterThanOrEqual(2);
  });

  it("fails on an unknown id", () => {
    expect(capture(["button", "nope"]).ok).toBe(false);
  });
});
