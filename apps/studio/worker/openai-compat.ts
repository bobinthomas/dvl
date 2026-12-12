import { z } from "zod/v4";
import type { ModelClient, ModelRequest, ModelResult } from "./model.js";

/**
 * Most model providers accept OpenAI's chat-completions request, so one
 * client over plain fetch covers OpenAI, Google Gemini, OpenRouter and any
 * compatible endpoint. The checker, not the provider, decides what's valid.
 */
export const PROVIDERS = {
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1" },
  gemini: { label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1" },
} as const;

export interface CompatConfig {
  /** Shown in error messages, e.g. "OpenRouter". */
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

type Message = { role: "system" | "user" | "assistant"; content: string };

class ProviderError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** The provider's own explanation, from OpenAI's `{error:{message}}` or Gemini's `[{error:{message}}]`. */
function errorMessage(body: unknown): string | undefined {
  const first = Array.isArray(body) ? body[0] : body;
  const message = (first as { error?: { message?: unknown } } | undefined)?.error?.message;
  return typeof message === "string" ? message.slice(0, 300) : undefined;
}

/** The first JSON object in the reply, with or without a code fence around it. */
function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const candidate = (fenced ?? text).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end < start) throw new Error("no JSON object in the reply");
  return JSON.parse(candidate.slice(start, end + 1));
}

export function openAiCompatibleClient(config: CompatConfig, fetchFn: typeof fetch = fetch): ModelClient {
  const url = `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  async function complete(messages: Message[], responseFormat: unknown) {
    let res: Response;
    try {
      res = await fetchFn(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify({ model: config.model, messages, response_format: responseFormat }),
      });
    } catch {
      throw new ProviderError(0, `Couldn't reach ${config.name}. Retry.`);
    }
    const body = (await res.json().catch(() => undefined)) as
      | { choices?: { message?: { content?: string | null }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } }
      | undefined;
    if (!res.ok) throw new ProviderError(res.status, errorMessage(body) ?? `HTTP ${res.status}`);
    const choice = body?.choices?.[0];
    return {
      content: choice?.message?.content ?? "",
      finish: choice?.finish_reason,
      usage: { inputTokens: body?.usage?.prompt_tokens ?? 0, outputTokens: body?.usage?.completion_tokens ?? 0 },
    };
  }

  return {
    async parse<T>(req: ModelRequest<T>): Promise<ModelResult<T>> {
      const { $schema: _drop, ...schema } = z.toJSONSchema(req.schema) as Record<string, unknown>;
      const schemaText = JSON.stringify(schema);
      let format: unknown = { type: "json_schema", json_schema: { name: "answer", schema, strict: false } };
      let messages: Message[] = [
        { role: "system", content: req.system },
        { role: "user", content: req.user },
      ];
      const usage = { inputTokens: 0, outputTokens: 0 };

      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          let reply;
          try {
            reply = await complete(messages, format);
          } catch (err) {
            // Some providers don't take a JSON schema: ask again for plain JSON, with the schema in the instructions.
            if (err instanceof ProviderError && err.status === 400 && /response_format|json_schema|schema/i.test(err.message) && attempt === 0) {
              format = { type: "json_object" };
              messages = [{ role: "system", content: `${req.system}\n\nAnswer with one JSON object that matches this JSON Schema, and nothing else:\n${schemaText}` }, messages[1]];
              reply = await complete(messages, format);
            } else throw err;
          }
          usage.inputTokens += reply.usage.inputTokens;
          usage.outputTokens += reply.usage.outputTokens;
          if (reply.finish === "length") return { error: `${config.name}'s answer was cut off. Try a smaller request.` };

          let problem: string;
          try {
            const parsed = req.schema.safeParse(extractJson(reply.content));
            if (parsed.success) return { output: parsed.data, usage };
            problem = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
          } catch (err) {
            problem = (err as Error).message;
          }
          if (attempt === 1) return { error: `${config.name} didn't return valid JSON for this step (${problem.slice(0, 200)}). Retry, or try a stronger model.` };
          messages = [
            ...messages,
            { role: "assistant", content: reply.content },
            { role: "user", content: `That answer didn't match the required JSON (${problem.slice(0, 500)}). Reply again with only the corrected JSON object matching this schema:\n${schemaText}` },
          ];
        }
        return { error: `${config.name} didn't return valid JSON for this step.` };
      } catch (err) {
        if (!(err instanceof ProviderError)) throw err;
        const badKey = err.status === 400 && /api key/i.test(err.message); // Gemini answers a bad key with 400
        if (err.status === 401 || err.status === 403 || badKey) return { error: `${config.name} rejected your API key. Check it in Settings.` };
        if (err.status === 0) return { error: err.message };
        return { error: `${config.name} returned ${err.status}: ${err.message}` };
      }
    },
  };
}
