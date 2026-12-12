import { describe, expect, it } from "vitest";
import { demoContract } from "../../fixtures/contract.js";
import { searchComponents } from "./search.js";

const { specs } = demoContract();

describe("FR-STU-02 searchComponents", () => {
  it("ranks status-indicator first for a saving status", () => {
    expect(searchComponents(specs, "status spinner while saving")[0].id).toBe("status-indicator");
  });

  it("ranks input first for an email field", () => {
    expect(searchComponents(specs, "email address field")[0].id).toBe("input");
  });

  it("is deterministic", () => {
    expect(searchComponents(specs, "plan badge")).toEqual(searchComponents(specs, "plan badge"));
  });

  it("returns at most `limit` results, all with a positive score", () => {
    const results = searchComponents(specs, "a form with a name field and a save button", 3);
    expect(results.length).toBeLessThanOrEqual(3);
    expect(results.every((r) => r.score > 0)).toBe(true);
  });

  it("returns nothing for an empty query", () => {
    expect(searchComponents(specs, "   ")).toEqual([]);
  });
});
