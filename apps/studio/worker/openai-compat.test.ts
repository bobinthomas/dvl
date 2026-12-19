// @vitest-environment node
import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { openAiCompatibleClient, PROVIDERS } from "./openai-compat.js";

interface Sent {
  url: string;
  auth: string | null;
  body: any;
}

/** Answers each call with the next canned response and records what was sent. */
function fakeProvider(replies: { status?: number; body: unknown }[]) {
  const sent: Sent[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), auth: new Headers(init?.headers).get("authorization"), body: JSON.parse(String(init?.body)) });
    const next = replies.shift() ?? { status: 500, body: { error: { message: "no more replies" } } };
    return Response.json(next.body, { status: next.status ?? 200 });
  }) as typeof fetch;
  return { fetchFn, sent };
}

const answer = (content: string, usage = { prompt_tokens: 120, completion_tokens: 30 }) => ({
  body: { choices: [{ message: { content }, finish_reason: "stop" }], usage },
});

const schema = z.object({ needs: z.array(z.object({ id: z.string(), title: z.string() })) });
const req = { system: "You are the Studio.", user: "Break this down.", schema };
const good = JSON.stringify({ needs: [{ id: "save", title: "Save" }] });

const client = (fetchFn: typeof fetch, baseUrl: string = PROVIDERS.openrouter.baseUrl) =>
  openAiCompatibleClient({ name: "OpenRouter", baseUrl, apiKey: "sk-or-test", model: "some/model:free" }, fetchFn);

describe("OpenAI-compatible providers", () => {
  it("sends the key, model, both messages and the JSON schema; returns the parsed answer and usage", async () => {
    const p = fakeProvider([answer(good)]);
    const r = await client(p.fetchFn).parse(req);
    expect(r).toEqual({ output: { needs: [{ id: "save", title: "Save" }] }, usage: { inputTokens: 120, outputTokens: 30 } });
    expect(p.sent[0].url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(p.sent[0].auth).toBe("Bearer sk-or-test");
    expect(p.sent[0].body.model).toBe("some/model:free");
    expect(p.sent[0].body.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
    expect(p.sent[0].body.response_format.type).toBe("json_schema");
    expect(p.sent[0].body.response_format.json_schema.schema.required).toEqual(["needs"]);
  });

  it("reads JSON wrapped in a code fence", async () => {
    const p = fakeProvider([answer("Here you go:\n```json\n" + good + "\n```")]);
    const r = await client(p.fetchFn).parse(req);
    expect("output" in r && r.output).toEqual({ needs: [{ id: "save", title: "Save" }] });
  });

  it("an answer that isn't valid JSON for the schema is sent back once with the problem, and usage adds up", async () => {
    const p = fakeProvider([answer('{"needs": [{"id": 1}]}'), answer(good)]);
    const r = await client(p.fetchFn).parse(req);
    expect("output" in r && r.output).toEqual({ needs: [{ id: "save", title: "Save" }] });
    expect("usage" in r && r.usage).toEqual({ inputTokens: 240, outputTokens: 60 });
    const retry = p.sent[1].body.messages;
    expect(retry.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(retry[3].content).toMatch(/didn't match the required JSON/);
  });

  it("gives up with an error after a second bad answer", async () => {
    const p = fakeProvider([answer("not json"), answer("still not json")]);
    const r = await client(p.fetchFn).parse(req);
    expect("error" in r && r.error).toMatch(/didn't return valid JSON/);
    expect(p.sent).toHaveLength(2);
  });

  it("a provider that rejects json_schema is asked again in plain JSON mode", async () => {
    const p = fakeProvider([{ status: 400, body: { error: { message: "response_format json_schema is not supported" } } }, answer(good)]);
    const r = await client(p.fetchFn).parse(req);
    expect("output" in r).toBe(true);
    expect(p.sent[1].body.response_format).toEqual({ type: "json_object" });
    expect(p.sent[1].body.messages[0].content).toContain('"needs"');
  });

  it("a rejected key names the provider and points to Settings", async () => {
    const p = fakeProvider([{ status: 401, body: { error: { message: "No auth credentials found" } } }]);
    const r = await client(p.fetchFn).parse(req);
    expect("error" in r && r.error).toBe("OpenRouter rejected your API key. Check it in Settings.");
  });

  it("Gemini's 400 for a bad key is treated as a rejected key", async () => {
    const p = fakeProvider([{ status: 400, body: [{ error: { code: 400, message: "Please pass a valid API key", status: "INVALID_ARGUMENT" } }] }]);
    const r = await client(p.fetchFn).parse(req);
    expect("error" in r && r.error).toBe("OpenRouter rejected your API key. Check it in Settings.");
  });

  it("other errors show the provider's own message, in OpenAI's or Gemini's shape", async () => {
    const a = await client(fakeProvider([{ status: 404, body: { error: { message: "model some/model:free not found" } } }]).fetchFn).parse(req);
    expect("error" in a && a.error).toBe("OpenRouter returned 404: model some/model:free not found");
    const b = await client(fakeProvider([{ status: 429, body: [{ error: { message: "Quota exceeded for metric" } }] }]).fetchFn).parse(req);
    expect("error" in b && b.error).toBe("OpenRouter returned 429: Quota exceeded for metric");
  });

  it("a trailing slash on the base URL doesn't double up", async () => {
    const p = fakeProvider([answer(good)]);
    await client(p.fetchFn, "https://example.test/v1/").parse(req);
    expect(p.sent[0].url).toBe("https://example.test/v1/chat/completions");
  });

  it("with no model named, asks the provider which models the key can use and picks a chat model", async () => {
    const sent: Sent[] = [];
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ url: String(input), auth: new Headers(init?.headers).get("authorization"), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (String(input).endsWith("/models")) {
        return Response.json({ data: [{ id: "text-embedding-3-small" }, { id: "dall-e-3" }, { id: "gpt-4.1-mini" }, { id: "gpt-4o" }] });
      }
      return Response.json(answer(good).body);
    }) as typeof fetch;
    const r = openAiCompatibleClient({ name: "OpenAI", baseUrl: PROVIDERS.openai.baseUrl, apiKey: "sk-test", model: "" }, fetchFn);
    expect("output" in (await r.parse(req))).toBe(true);
    expect(sent[0].url).toBe("https://api.openai.com/v1/models");
    expect(sent[0].auth).toBe("Bearer sk-test");
    expect(sent[1].body.model).toBe("gpt-4.1-mini");
  });

  it("picks the cheapest model of the strongest family, so a small balance still works", async () => {
    const fetchFn = (async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/models")) {
        return Response.json({
          data: [
            { id: "openai/gpt-5.6", pricing: { prompt: "0.00001" } },
            { id: "openai/gpt-5-mini", pricing: { prompt: "0.00000025" } },
            { id: "some/older", pricing: { prompt: "0.00000001" } },
          ],
        });
      }
      return Response.json(answer(good).body);
    }) as typeof fetch;
    const sent: Sent[] = [];
    const counting = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith("/models")) sent.push({ url: String(input), auth: null, body: JSON.parse(String(init?.body)) });
      return fetchFn(input, init);
    }) as typeof fetch;
    const r = openAiCompatibleClient({ name: "OpenAI", baseUrl: PROVIDERS.openai.baseUrl, apiKey: "sk-test", model: "" }, counting);
    expect("output" in (await r.parse(req))).toBe(true);
    expect(sent[0].body.model).toBe("openai/gpt-5-mini");
  });

  it("a key whose model list has no chat model says so", async () => {
    const fetchFn = (async () => Response.json({ data: [{ id: "text-embedding-3" }] })) as typeof fetch;
    const r = await openAiCompatibleClient({ name: "OpenAI", baseUrl: PROVIDERS.openai.baseUrl, apiKey: "sk-test", model: "" }, fetchFn).parse(req);
    expect("error" in r && r.error).toMatch(/no chat model/);
  });

  it("an answer cut off by the token limit says so", async () => {
    const p = fakeProvider([{ body: { choices: [{ message: { content: '{"needs": [' }, finish_reason: "length" }], usage: { prompt_tokens: 1, completion_tokens: 1 } } }]);
    const r = await client(p.fetchFn).parse(req);
    expect("error" in r && r.error).toMatch(/cut off/);
  });
});
