import { describe, expect, it } from "vitest";
import { demoContract } from "../../fixtures/contract.js";
import { buildSheet, slugify } from "./build-sheet.js";
import type { Session } from "./types.js";

const session: Session = {
  id: "s1",
  title: "Booking card",
  request: "A booking card with a date chip and a confirm button",
  needs: [
    { id: "n1", title: "Confirm", description: "Confirm the booking", content: ["Confirm"], behaviours: ["submits"] },
    { id: "n2", title: "Date chip", description: "Shows the date", content: ["Mon 14 Dec"], behaviours: [] },
  ],
  matches: {
    n1: { needId: "n1", kind: "reuse", components: ["Button"], rationale: "A primary action" },
    n2: { needId: "n2", kind: "gap", components: [], rationale: "Nothing shows a date" },
  },
  trees: { n1: { component: "Button", props: { variant: "primary" }, children: ["Confirm"] } },
  specs: { n2: { id: "date-chip", name: "DateChip" } },
  designs: {},
  log: [
    { step: "breakdown", action: "approve", summary: "Approved 2 needs" },
    { step: "propose", needId: "n2", action: "edit", summary: "Renamed to DateChip" },
    { step: "design", needId: "n2", action: "approve", summary: "Design approved by dana in Figma" },
  ],
  calls: 4,
};

describe("FR-STU-02 buildSheet", () => {
  it("writes the new specs and BUILD.md", () => {
    const { files } = buildSheet(session, demoContract());
    expect(Object.keys(files).sort()).toEqual(["BUILD.md", "components/date-chip/spec.json"]);
    expect(files["components/date-chip/spec.json"]).toBe(JSON.stringify(session.specs.n2, null, 2) + "\n");
  });

  it("the markdown lists the request, the reuse with its JSX, the new component and the decision log in order", () => {
    const { markdown } = buildSheet(session, demoContract());
    expect(markdown).toContain("## Request");
    expect(markdown).toContain('<Button variant="primary">');
    expect(markdown).toContain("## New components");
    expect(markdown).toContain("`date-chip`");
    const log = markdown.slice(markdown.indexOf("## Decision log"));
    expect(log.indexOf("Approved 2 needs")).toBeLessThan(log.indexOf("Renamed to DateChip"));
    expect(markdown).not.toContain("\r");
  });

  it("is byte-stable for the same session", () => {
    expect(buildSheet(session, demoContract())).toEqual(buildSheet(session, demoContract()));
  });

  it("names the designer who approved each new component, and says so in the log", () => {
    const drawn: Session = {
      ...session,
      designs: { n2: { fileKey: "K", commentId: "c1", sentAt: "", approvedBy: "dana", approvedAt: "2026-12-14T11:00:00Z", check: { ok: true, matched: [], missing: [], issues: [] } } },
    };
    const { markdown } = buildSheet(drawn, demoContract());
    expect(markdown).toContain("Design approved by dana in Figma.");
    expect(markdown).toContain("**design**");
  });

  it("adds the Storybook story of a new component that passed the spec rules", () => {
    const contract = demoContract();
    const badge = contract.specs.find((s) => s.id === "badge")!;
    const withBadge: Session = { ...session, specs: { n2: badge } };
    const { files, markdown } = buildSheet(withBadge, contract);
    expect(files["generated/stories/Badge.stories.tsx"]).toContain("export default meta;");
    expect(markdown).toContain("Storybook story");
  });
});

describe("slugify", () => {
  it("makes a kebab-case slug", () => {
    expect(slugify("  Account Settings: page! ")).toBe("account-settings-page");
  });
});
