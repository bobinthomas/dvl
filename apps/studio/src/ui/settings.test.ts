import { beforeEach, describe, expect, it } from "vitest";
import { detectProvider } from "../core/providers.js";
import { getSettings, saveSettings, settingsHeaders, targetChanged, type Settings } from "./settings.js";

const full: Settings = {
  provider: "openrouter",
  apiKey: "sk-or-x",
  model: "vendor/model:free",
  baseUrl: "",
  githubToken: "ghp_y",
  figmaToken: "figd_z",
  figmaFile: "https://www.figma.com/design/ANKNyWv3v2bP6eWjpFH3gO/DS",
  repo: "acme/parts",
  branch: "main",
};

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
    saveSettings({ ...full, apiKey: "  sk-or-x \n", githubToken: " ", repo: " acme/parts ", model: " vendor/model:free " });
    expect(getSettings()).toEqual({ ...full, githubToken: "" });
  });

  it("a corrupted or old-shaped stored value is ignored", () => {
    saveSettings(full);
    const key = sessionStorage.key(0)!;
    sessionStorage.setItem(key, "{not json");
    expect(getSettings()).toBeUndefined();
    sessionStorage.setItem(key, JSON.stringify({ anthropicKey: "x", githubToken: "", repo: "a/b", branch: "main" }));
    expect(getSettings()).toBeUndefined();
  });

  it("headers carry the provider, key, model and repo; nothing empty", () => {
    saveSettings({ ...full, githubToken: "", figmaToken: "", figmaFile: "" });
    expect(settingsHeaders()).toEqual({
      "x-model-provider": "openrouter",
      "x-model-key": "sk-or-x",
      "x-model-name": "vendor/model:free",
      "x-contract-repo": "acme/parts",
      "x-contract-branch": "main",
    });
  });

  it("the Figma token and file go with every request, for the designer stage", () => {
    saveSettings(full);
    expect(settingsHeaders()["x-figma-token"]).toBe("figd_z");
    expect(settingsHeaders()["x-figma-file"]).toBe("https://www.figma.com/design/ANKNyWv3v2bP6eWjpFH3gO/DS");
  });

  it("the base URL is sent only for a custom endpoint", () => {
    saveSettings({ ...full, baseUrl: "https://llm.example.com/v1" });
    expect(settingsHeaders()["x-model-base-url"]).toBeUndefined();
    saveSettings({ ...full, provider: "custom", baseUrl: "https://llm.example.com/v1" });
    expect(settingsHeaders()["x-model-base-url"]).toBe("https://llm.example.com/v1");
  });

  it("no settings, no headers", () => {
    expect(settingsHeaders()).toEqual({});
  });

  it("the provider is read from the key, so a pasted key is enough", () => {
    expect(detectProvider("sk-ant-api03-x")).toBe("anthropic");
    expect(detectProvider("sk-or-v1-x")).toBe("openrouter");
    expect(detectProvider("sk-proj-x")).toBe("openai");
    expect(detectProvider("AIzaSyX")).toBe("gemini");
    expect(detectProvider("  AIzaSyX ")).toBe("gemini");
    expect(detectProvider("not-a-key")).toBeUndefined();
    expect(detectProvider("")).toBeUndefined();
  });

  it("changing the repo or branch is a new target; changing keys or model is not", () => {
    expect(targetChanged(full, { ...full, apiKey: "other", provider: "gemini" })).toBe(false);
    expect(targetChanged(full, { ...full, branch: "next" })).toBe(true);
    expect(targetChanged(full, { ...full, repo: "acme/other" })).toBe(true);
    expect(targetChanged(undefined, full)).toBe(false);
  });
});
