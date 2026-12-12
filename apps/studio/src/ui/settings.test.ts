import { beforeEach, describe, expect, it } from "vitest";
import { getSettings, saveSettings, settingsHeaders, targetChanged } from "./settings.js";

const full = { anthropicKey: "sk-ant-x", githubToken: "ghp_y", repo: "acme/parts", branch: "main" };

beforeEach(() => {
  sessionStorage.clear();
  saveSettings(undefined);
});

describe("BYOK settings", () => {
  it("nothing is set until the visitor saves", () => {
    expect(getSettings()).toBeUndefined();
  });

  it("saved settings live in sessionStorage, not localStorage", () => {
    saveSettings(full);
    expect(getSettings()).toEqual(full);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(1);
  });

  it("values are trimmed", () => {
    saveSettings({ anthropicKey: "  sk-ant-x \n", githubToken: " ", repo: " acme/parts ", branch: " main " });
    expect(getSettings()).toEqual({ anthropicKey: "sk-ant-x", githubToken: "", repo: "acme/parts", branch: "main" });
  });

  it("a corrupted stored value is ignored", () => {
    saveSettings(full);
    sessionStorage.setItem(sessionStorage.key(0)!, "{not json");
    expect(getSettings()).toBeUndefined();
  });

  it("headers carry only what was given", () => {
    saveSettings({ ...full, githubToken: "" });
    expect(settingsHeaders()).toEqual({ "x-anthropic-key": "sk-ant-x", "x-contract-repo": "acme/parts", "x-contract-branch": "main" });
  });

  it("no settings, no headers", () => {
    expect(settingsHeaders()).toEqual({});
  });

  it("changing the repo or branch is a new target; changing keys is not", () => {
    expect(targetChanged(full, { ...full, anthropicKey: "other" })).toBe(false);
    expect(targetChanged(full, { ...full, branch: "next" })).toBe(true);
    expect(targetChanged(full, { ...full, repo: "acme/other" })).toBe(true);
    expect(targetChanged(undefined, full)).toBe(false);
  });
});
