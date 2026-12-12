import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api.js";
import { isReplay, replayRequest, resetReplay } from "./replay.js";
import recording from "../../fixtures/replay/demo-session.json";

describe("FR-STU-07 offline replay", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/?replay=demo");
    resetReplay();
    vi.useFakeTimers();
    vi.stubGlobal("fetch", () => {
      throw new Error("replay must not touch the network");
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });

  it("is on only with ?replay=demo", () => {
    expect(isReplay()).toBe(true);
    window.history.pushState({}, "", "/");
    expect(isReplay()).toBe(false);
  });

  it("returns recorded responses for each path in order, with no fetch", async () => {
    const verifies = recording.calls.filter((c) => c.path === "verify");
    const first = api("verify", {});
    await vi.runAllTimersAsync();
    expect(await first).toEqual(verifies[0].data);
    const second = api("verify", {});
    await vi.runAllTimersAsync();
    expect(await second).toEqual(verifies[1].data);
  });

  it("offers the recorded request so the person starts where the recording did", () => {
    expect(replayRequest()).toEqual({ title: recording.title, request: recording.request });
  });

  it("fails clearly when the recording runs out", async () => {
    const prs = recording.calls.filter((c) => c.path === "pr").length;
    for (let i = 0; i < prs; i++) {
      const p = api("pr", {});
      await vi.runAllTimersAsync();
      await p;
    }
    const extra = api("pr", {}).catch((e: Error) => e.message);
    await vi.runAllTimersAsync();
    expect(await extra).toMatch(/recording has no more/i);
  });
});
