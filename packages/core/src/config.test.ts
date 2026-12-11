import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CONFIG_FILE } from "./brand.js";
import { ConfigError, ProjectConfigSchema, loadProjectConfig } from "./config.js";

describe("FR-CON-04 project config", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("accepts a config with only components and tokens, and fills defaults", () => {
    const config = ProjectConfigSchema.parse({ components: "components", tokens: "tokens/tokens.json" });
    expect(config.generate).toEqual({ outDir: "generated", react: true, reactNative: true, stories: true, tests: true, docs: true });
    expect(config.rules).toEqual({});
    expect(config.packages).toEqual({});
  });

  it("rejects a config without tokens", () => {
    expect(ProjectConfigSchema.safeParse({ components: "components" }).success).toBe(false);
  });

  it("rejects unknown keys and malformed rule IDs", () => {
    expect(ProjectConfigSchema.safeParse({ components: "c", tokens: "t", extra: 1 }).success).toBe(false);
    expect(ProjectConfigSchema.safeParse({ components: "c", tokens: "t", rules: { C007: "warn" } }).success).toBe(false);
  });

  it("FR-REPO-07 loads the config file and resolves paths against its folder", () => {
    dir = mkdtempSync(join(tmpdir(), "config-test-"));
    writeFileSync(join(dir, CONFIG_FILE), JSON.stringify({ components: "specs", tokens: "t.json" }));
    const resolved = loadProjectConfig(dir);
    expect(resolved.componentsDir).toBe(join(dir, "specs"));
    expect(resolved.tokensPath).toBe(join(dir, "t.json"));
    expect(resolved.outDir).toBe(join(dir, "generated"));
  });

  it("FR-REPO-07 throws ConfigError when the file is missing", () => {
    dir = mkdtempSync(join(tmpdir(), "config-test-"));
    expect(() => loadProjectConfig(dir!)).toThrow(ConfigError);
  });
});
