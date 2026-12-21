import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkUsageTree } from "@dvl/validator";
import { demoContract } from "../../fixtures/contract.js";
import agentRecording from "../../fixtures/replay/agent-session.json";
import recording from "../../fixtures/replay/demo-session.json";
import { checkSpecDraft } from "../core/checks.js";
import type { AgentStreamEvent, UsageNode } from "../core/types.js";
import { api, streamAgent } from "./api.js";
import { isAgentReplay, isReplay, replayRequest, resetReplay } from "./replay.js";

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

describe("recorded agent replay (?replay=agent)", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/?replay=agent");
    resetReplay();
    vi.useFakeTimers();
    vi.stubGlobal("fetch", () => {
      throw new Error("agent replay must not touch the network");
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });

  it("enables both replay flags and streams question then review runs", async () => {
    expect(isReplay()).toBe(true);
    expect(isAgentReplay()).toBe(true);
    expect(replayRequest()).toEqual({ title: agentRecording.title, request: agentRecording.request });

    const firstEvents: AgentStreamEvent[] = [];
    const p1 = streamAgent({}, (e) => firstEvents.push(e));
    await vi.runAllTimersAsync();
    const r1 = await p1;
    expect(r1.status).toBe("question");
    expect(firstEvents.map((e) => e.type)).toEqual(["trace", "trace", "done"]);

    const secondEvents: AgentStreamEvent[] = [];
    const p2 = streamAgent({}, (e) => secondEvents.push(e));
    await vi.runAllTimersAsync();
    const r2 = await p2;
    expect(r2.status).toBe("review");
    expect(secondEvents[secondEvents.length - 1].type).toBe("done");
  });

  it("ships trees and a proposed spec that pass the demo contract checks", () => {
    const contract = demoContract();
    const reviewRun = agentRecording.runs[1];
    for (const [needId, tree] of Object.entries(reviewRun.session.trees)) {
      const issues = checkUsageTree(contract.specs, tree as UsageNode, needId).filter((f) => f.severity === "error");
      expect(issues).toEqual([]);
    }
    const specCheck = checkSpecDraft(JSON.stringify(reviewRun.pending?.result.proposal), contract);
    expect(specCheck.findings.filter((f) => f.severity === "error")).toEqual([]);
  });
});
