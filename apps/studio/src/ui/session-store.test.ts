import { describe, expect, it } from "vitest";
import { newSession, parseSaved } from "./session-store.js";

describe("review fixes: stored and imported sessions", () => {
  it("accepts a real session", () => {
    const s = newSession();
    expect(parseSaved(JSON.stringify(s))).toEqual(s);
  });

  it("rejects a file with the wrong shape instead of white-screening", () => {
    expect(parseSaved(JSON.stringify({ hello: "world" }))).toBeUndefined();
    expect(parseSaved(JSON.stringify({ session: { id: "x" }, stage: "build", cursor: 0 }))).toBeUndefined();
    expect(parseSaved("{not json")).toBeUndefined();
  });
});
