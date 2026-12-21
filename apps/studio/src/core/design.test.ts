import { describe, expect, it } from "vitest";
import { checkDesign, designApproved, designBrief, designStatus, diffBoundVariables, figmaFileKey, findApproval, flattenTokenNames, variantAxes, type CommentLike, type FigmaNodeLike } from "./design.js";
import type { DesignRecord } from "./types.js";

const spec = {
  id: "badge",
  name: "Badge",
  description: "A small label that shows a status, category or count.",
  props: [
    { name: "tone", type: "enum", required: false, values: ["neutral", "info", "success"] },
    { name: "label", type: "string", required: true },
  ],
  states: ["default"],
};

const bound = { fills: { type: "VARIABLE_ALIAS" } };

function file(component?: FigmaNodeLike): FigmaNodeLike {
  return {
    name: "Design system",
    type: "DOCUMENT",
    children: component ? [{ name: "Components", type: "FRAME", children: [component] }] : [],
  };
}

describe("the comment sent to Figma", () => {
  it("names the component as the spec does, so the designer's layer matches", () => {
    const brief = designBrief(spec);
    expect(brief).toContain("Badge");
    expect(brief).toContain("id: badge");
    expect(brief).toContain("- tone: enum (neutral | info | success)");
    expect(brief).toContain("- label *: string");
    expect(brief).toContain(`name the component "Badge"`);
  });

  it("says how to approve, and stays within a comment's length", () => {
    expect(designBrief(spec)).toMatch(/Reply "Approved" to this comment/);
    const long = designBrief({ name: "X", description: "a".repeat(6000) });
    expect(long.length).toBeLessThanOrEqual(4000);
  });
});

describe("which reply counts as an approval", () => {
  const comment = (id: string, message: string, parent_id?: string, handle?: string): CommentLike => ({
    id,
    message,
    parent_id,
    created_at: "2026-12-14T10:00:00Z",
    user: handle ? { handle } : undefined,
  });

  it("a reply to the Studio's comment that says approved", () => {
    const approval = findApproval([comment("c1", "New component for review: Badge"), comment("c2", "Approved — match the spec", "c1", "dana")], "c1");
    expect(approval).toEqual({ approvedBy: "dana", approvedAt: "2026-12-14T10:00:00Z", note: "Approved — match the spec" });
  });

  it("a top-level comment, or one that only mentions the design, is not an approval", () => {
    expect(findApproval([comment("c2", "Approved", undefined, "dana")], "c1")).toBeUndefined();
    expect(findApproval([comment("c2", "Can you send the tokens?", "c1", "dana")], "c1")).toBeUndefined();
  });
});

describe("does the Figma file hold the component", () => {
  it("a component set with the spec's name and a bound variable passes", () => {
    const check = checkDesign(spec, file({ name: "Badge", type: "COMPONENT_SET", children: [{ name: "Tone=Info", type: "COMPONENT", boundVariables: bound }] }));
    expect(check).toEqual({ ok: true, matched: ["tone"], missing: [], issues: [] });
  });

  it("a name written another way still matches", () => {
    const check = checkDesign(spec, file({ name: "badge", type: "COMPONENT", boundVariables: bound }));
    expect(check.ok).toBe(true);
  });

  it("no component with that name fails, and says so", () => {
    const check = checkDesign(spec, file({ name: "Chip", type: "COMPONENT", boundVariables: bound }));
    expect(check.ok).toBe(false);
    expect(check.issues[0]).toContain(`no component or component set named "Badge"`);
  });

  it("a component with no shared variable fails", () => {
    const check = checkDesign(spec, file({ name: "Badge", type: "COMPONENT" }));
    expect(check.ok).toBe(false);
    expect(check.issues[0]).toContain("bound to a shared variable");
  });

  it("a variant axis the designer left out is reported but does not block", () => {
    const check = checkDesign(spec, file({ name: "Badge", type: "COMPONENT", boundVariables: bound }));
    expect(check.ok).toBe(true);
    expect(check.missing).toEqual(["tone"]);
  });

  it("only props with fixed values are variant axes", () => {
    expect(variantAxes(spec)).toEqual(["tone"]);
  });
});

describe("the gate", () => {
  const record = (over: Partial<DesignRecord> = {}): DesignRecord => ({ fileKey: "abc", commentId: "c1", sentAt: "", ...over });

  it("needs both a person's approval and a matching file", () => {
    expect(designApproved(undefined)).toBe(false);
    expect(designApproved(record())).toBe(false);
    expect(designApproved(record({ approvedBy: "dana" }))).toBe(false);
    expect(designApproved(record({ check: { ok: true, matched: [], missing: [], issues: [] } }))).toBe(false);
    expect(designApproved(record({ approvedBy: "dana", check: { ok: true, matched: [], missing: [], issues: [] } }))).toBe(true);
  });

  it("shows four states: not sent, sent, approved, approved but not matching", () => {
    expect(designStatus(undefined)).toBe("not-sent");
    expect(designStatus(record())).toBe("sent");
    expect(designStatus(record({ approvedBy: "dana", check: { ok: true, matched: [], missing: [], issues: [] } }))).toBe("approved");
    expect(designStatus(record({ approvedBy: "dana", check: { ok: false, matched: [], missing: [], issues: ["x"] } }))).toBe("mismatch");
  });
});

describe("figmaFileKey", () => {
  it("reads a key from a file URL or takes a bare key", () => {
    expect(figmaFileKey("https://www.figma.com/design/ANKNyWv3v2bP6eWjpFH3gO/DS?node-id=1-2")).toBe("ANKNyWv3v2bP6eWjpFH3gO");
    expect(figmaFileKey("https://figma.com/file/ANKNyWv3v2bP6eWjpFH3gO/DS")).toBe("ANKNyWv3v2bP6eWjpFH3gO");
    expect(figmaFileKey("  ANKNyWv3v2bP6eWjpFH3gO  ")).toBe("ANKNyWv3v2bP6eWjpFH3gO");
  });

  it("rejects anything that is not a file", () => {
    expect(figmaFileKey("https://example.com/design/ANKNyWv3v2bP6eWjpFH3gO")).toBeUndefined();
    expect(figmaFileKey("short")).toBeUndefined();
    expect(figmaFileKey("")).toBeUndefined();
  });
});

describe("token diff against contract tokens", () => {
  const tokens = {
    color: {
      brand: { blue: { 500: { $value: "#0052CC", $type: "color" } } },
    },
    spacing: { md: { $value: "12px", $type: "dimension" } },
  };

  it("flattens DTCG token leaf paths", () => {
    expect(flattenTokenNames(tokens)).toEqual(["color.brand.blue.500", "spacing.md"]);
  });

  it("matches Figma slash variable names to dot token paths and flags unmatched ones", () => {
    const node: FigmaNodeLike = {
      id: "5:10",
      name: "Badge",
      type: "COMPONENT",
      boundVariables: {
        fills: [{ type: "VARIABLE_ALIAS", id: "VariableID:1" }],
        strokes: [{ type: "VARIABLE_ALIAS", id: "VariableID:2" }],
      },
    };
    const diff = diffBoundVariables(node, tokens, {
      "VariableID:1": "color/brand/blue/500",
      "VariableID:2": "color/custom/purple",
    });
    expect(diff.matchedTokens).toEqual([{ token: "color.brand.blue.500", figmaName: "color/brand/blue/500" }]);
    expect(diff.unmatchedTokens).toEqual(["color/custom/purple"]);

    const check = checkDesign(spec, file(node), {
      tokens,
      variableNames: {
        "VariableID:1": "color/brand/blue/500",
        "VariableID:2": "color/custom/purple",
      },
    });
    expect(check.nodeId).toBe("5:10");
    expect(check.matchedTokens).toEqual(diff.matchedTokens);
    expect(check.unmatchedTokens).toEqual(diff.unmatchedTokens);
  });
});
