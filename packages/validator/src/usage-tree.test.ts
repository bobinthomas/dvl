import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ComponentSpecSchema, type ComponentSpec } from "@dvl/core";
import { checkUsageTree, type UsageNode } from "./usage-tree.js";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();
const BUTTON: ComponentSpec = ComponentSpecSchema.parse(
  JSON.parse(readFileSync(join(ROOT, "fixtures", "consumer-app", "contract", "button", "spec.json"), "utf-8"))
);
const SPECS = [BUTTON];
const ok = { onPress: "() => {}" };

function rules(tree: UsageNode) {
  return checkUsageTree(SPECS, tree, "tree.json").map((i) => ({ rule: i.rule, severity: i.severity, pointer: i.pointer }));
}

describe("FR-STU-03 checkUsageTree", () => {
  it("DVL-C001 unknown component", () => {
    expect(rules({ component: "Card", props: {} })).toEqual([{ rule: "DVL-C001", severity: "error", pointer: "/component" }]);
  });

  it("DVL-C002 undeclared prop", () => {
    expect(rules({ component: "Button", props: { ...ok, tone: "x" } })).toEqual([
      { rule: "DVL-C002", severity: "error", pointer: "/props/tone" },
    ]);
  });

  it("DVL-C003 illegal enum value", () => {
    expect(rules({ component: "Button", props: { ...ok, variant: "ghost" } })).toEqual([
      { rule: "DVL-C003", severity: "error", pointer: "/props/variant" },
    ]);
  });

  it("DVL-C004 illegal combination", () => {
    expect(rules({ component: "Button", props: { ...ok, variant: "tertiary", size: "large" } })).toEqual([
      { rule: "DVL-C004", severity: "error", pointer: "/props" },
    ]);
  });

  it("DVL-C005 missing required prop", () => {
    expect(rules({ component: "Button", props: { variant: "primary" } })).toEqual([
      { rule: "DVL-C005", severity: "error", pointer: "/props" },
    ]);
  });

  it("DVL-C006 deprecated value is a warning", () => {
    expect(rules({ component: "Button", props: { ...ok, size: "small" } })).toEqual([
      { rule: "DVL-C006", severity: "warn", pointer: "/props/size" },
    ]);
  });

  it("recurses into children with pointers", () => {
    const tree: UsageNode = {
      component: "Button",
      props: ok,
      children: ["Save", { component: "Button", props: { ...ok, tone: "x" } }],
    };
    expect(rules(tree)).toEqual([{ rule: "DVL-C002", severity: "error", pointer: "/children/1/props/tone" }]);
  });

  it("clean tree has no issues", () => {
    expect(rules({ component: "Button", props: { ...ok, variant: "secondary", size: "medium" }, children: ["Save"] })).toEqual([]);
  });

  it("every issue names the file and a fix", () => {
    const [issue] = checkUsageTree(SPECS, { component: "Button", props: { ...ok, variant: "ghost" } }, "tree.json");
    expect(issue.file).toBe("tree.json");
    expect(issue.fix).toContain("primary");
  });
});
