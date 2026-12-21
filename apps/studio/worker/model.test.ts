// @vitest-environment node
import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { anthropicClient } from "./model.js";

/** Answers every call with one canned HTTP response, the way the Anthropic API would. */
const replyWith = (status: number, body: unknown): typeof fetch =>
  (async () => Response.json(body, { status, headers: { "request-id": "req_test" } })) as typeof fetch;

const req = { system: "s", user: "u", schema: z.object({ ok: z.boolean() }) };

describe("model errors reach the person in Anthropic's own words", () => {
  it("a 400 shows the API's message, so the cause is visible", async () => {
    const model = anthropicClient("sk-ant-test", replyWith(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }));
    const r = await model.parse(req);
    expect("error" in r && r.error).toMatch(/400/);
    expect("error" in r && r.error).toMatch(/credit balance is too low/);
  });

  it("a rejected key says to check it in Settings", async () => {
    const model = anthropicClient("sk-ant-test", replyWith(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }));
    const r = await model.parse(req);
    expect("error" in r && r.error).toMatch(/rejected your API key/);
  });

  it("a model the key can't use names the model", async () => {
    const model = anthropicClient("sk-ant-test", replyWith(404, { type: "error", error: { type: "not_found_error", message: "model: claude-opus-5-5" } }));
    const r = await model.parse(req);
    expect("error" in r && r.error).toMatch(/model: claude-opus-5-5/);
  });
});
