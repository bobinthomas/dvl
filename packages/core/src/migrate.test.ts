import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrateSpecObject, migrateSpecText } from "./migrate.js";
import { ComponentSpecSchema, SCHEMA_VERSION } from "./schema.js";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();
const V1_DIR = join(ROOT, "fixtures", "specs-v1");
const v1Files = readdirSync(V1_DIR).filter((f) => f.endsWith(".json"));

describe("FR-CON-02 migrate-spec v1 to v2", () => {
  it.each(v1Files)("FR-CON-02 keeps every v1 field equal in %s", (file) => {
    const text = readFileSync(join(V1_DIR, file), "utf-8");
    const v1 = JSON.parse(text) as Record<string, unknown>;
    const outcome = migrateSpecText(text);
    expect(outcome.status).toBe("migrated");
    if (outcome.status !== "migrated") return;
    const v2 = JSON.parse(outcome.text) as Record<string, unknown>;
    expect(v2.schemaVersion).toBe(SCHEMA_VERSION);
    for (const [key, value] of Object.entries(v1)) expect(v2[key]).toEqual(value);
    expect(Object.keys(v2)).toEqual(["schemaVersion", ...Object.keys(v1)]);
  });

  it.each(v1Files)("FR-CON-01 %s validates against schema v2 after migration", (file) => {
    const outcome = migrateSpecText(readFileSync(join(V1_DIR, file), "utf-8"));
    if (outcome.status !== "migrated") throw new Error(outcome.status);
    const result = ComponentSpecSchema.safeParse(JSON.parse(outcome.text));
    expect(result.success ? [] : result.error.issues).toEqual([]);
  });

  it("FR-CON-01 rejects a v1 spec that was not migrated", () => {
    const v1 = JSON.parse(readFileSync(join(V1_DIR, v1Files[0]), "utf-8"));
    const result = ComponentSpecSchema.safeParse(v1);
    expect(result.success).toBe(false);
    expect(result.success ? "" : result.error.issues[0].message).toContain("migrate-spec");
  });

  it("leaves the rest of the text untouched", () => {
    const text = readFileSync(join(V1_DIR, v1Files[0]), "utf-8");
    const outcome = migrateSpecText(text);
    if (outcome.status !== "migrated") throw new Error(outcome.status);
    expect(outcome.text.replace(/\r?\n {2}"schemaVersion": 2,/, "")).toBe(text);
  });

  it("is a no-op on a v2 spec and refuses unknown versions", () => {
    expect(migrateSpecText('{ "schemaVersion": 2 }').status).toBe("current");
    expect(migrateSpecText('{ "schemaVersion": 9 }').status).toBe("error");
    expect(migrateSpecText("[1]").status).toBe("error");
  });

  it("handles single-line objects", () => {
    const outcome = migrateSpecText('{ "id": "x" }');
    expect(outcome.status === "migrated" && JSON.parse(outcome.text)).toEqual(migrateSpecObject({ id: "x" }));
  });
});

describe("FR-CON-01 schema v2 fields", () => {
  const base = () => {
    const outcome = migrateSpecText(readFileSync(join(V1_DIR, "button.json"), "utf-8"));
    if (outcome.status !== "migrated") throw new Error(outcome.status);
    return JSON.parse(outcome.text) as Record<string, any>;
  };

  it("accepts the PRD's Button variant prop with valueGuidance and related", () => {
    const spec = base();
    const variant = spec.props.find((p: { name: string }) => p.name === "variant");
    variant.valueGuidance = {
      primary: { use: "The one action that moves the task forward.", avoid: "Two primaries in one view." },
      secondary: { use: "A real alternative to the primary." },
    };
    variant.related = ["size", "disabled"];
    spec.guidance = { use: "Starts an action." };
    spec.contentConstraints = [{ part: "label", maxLines: 1, truncation: "end" }];
    expect(ComponentSpecSchema.safeParse(spec).success).toBe(true);
  });

  it("rejects valueGuidance for a value the prop does not declare", () => {
    const spec = base();
    spec.props.find((p: { name: string }) => p.name === "variant").valueGuidance = { ghost: { use: "x" } };
    expect(ComponentSpecSchema.safeParse(spec).success).toBe(false);
  });

  it("rejects valueGuidance on a non-enum prop", () => {
    const spec = base();
    spec.props.find((p: { type: string }) => p.type === "boolean").valueGuidance = { true: { use: "x" } };
    expect(ComponentSpecSchema.safeParse(spec).success).toBe(false);
  });
});
