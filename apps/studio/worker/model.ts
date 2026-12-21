import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod/v4";
import type { Attempt, StepResult, Usage, ValidationIssue } from "../src/core/types.js";

export const MODEL = "claude-opus-5-5";
export const MAX_ATTEMPTS = 3;

export interface ModelRequest<T> {
  /** Stable across a session, so it is cached. */
  system: string;
  user: string;
  schema: z.ZodType<T>;
}

export const PROVIDER_IDS = ["anthropic", "openai", "gemini", "openrouter", "custom"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** Which model to call and with whose key. Built per request from the visitor's settings. */
export interface ModelConfig {
  provider: ProviderId;
  apiKey: string;
  /** Empty means the provider's default; only Anthropic has one. */
  model: string;
  /** Only for "custom". */
  baseUrl: string;
}

export type ModelResult<T> = { output: T; usage: Usage } | { error: string };

/** The only thing the step handlers know about the model, so tests run without one. */
export interface ModelClient {
  parse<T>(req: ModelRequest<T>): Promise<ModelResult<T>>;
}

/** The API's own explanation, e.g. "Your credit balance is too low…", without the SDK's wrapping. */
function apiMessage(err: InstanceType<typeof Anthropic.APIError>): string {
  const body = err.error as { error?: { message?: unknown } } | undefined;
  const message = typeof body?.error?.message === "string" ? body.error.message : err.message;
  return message.slice(0, 300);
}

/** `fetchImpl` lets tests answer as the API would. */
export function anthropicClient(apiKey: string, fetchImpl?: typeof fetch, model: string = MODEL): ModelClient {
  const client = new Anthropic({ apiKey, maxRetries: 2, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  return {
    async parse<T>(req: ModelRequest<T>): Promise<ModelResult<T>> {
      try {
        const response = await client.beta.messages.parse({
          model,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: "medium", format: betaZodOutputFormat(req.schema) },
          system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: req.user }],
        });
        if (response.stop_reason === "refusal") return { error: "The model declined this request. Try rewording it." };
        if (response.stop_reason === "max_tokens") return { error: "The model's answer was cut off. Try a smaller request." };
        if (response.parsed_output == null) return { error: "The model's answer didn't match the expected shape. Try again." };
        return {
          output: response.parsed_output as T,
          usage: { inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0), outputTokens: response.usage.output_tokens },
        };
      } catch (err) {
        if (err instanceof Anthropic.RateLimitError) return { error: "The model is rate limited. Wait a minute and retry." };
        if (err instanceof Anthropic.AuthenticationError) return { error: "Anthropic rejected your API key. Check it in Settings." };
        if (err instanceof Anthropic.APIError) {
          if (err.status === undefined) return { error: "Couldn't reach the model service. Retry." };
          return { error: `Anthropic returned ${err.status}: ${apiMessage(err)}` };
        }
        // The SDK throws a plain AnthropicError when a refusal or a cut-off answer isn't valid JSON.
        if (err instanceof Anthropic.AnthropicError) return { error: "The model's answer was cut off or declined. Try again, or reword the request." };
        throw err;
      }
    },
  };
}

/**
 * The core loop: the model proposes, dvl checks, and findings go back to the
 * model until there are no errors or the attempts run out. Warnings never
 * cause a retry. Every attempt is returned so the person sees the whole story.
 */
export async function runWithReferee<Raw, T>(
  model: ModelClient,
  build: (feedback: ValidationIssue[]) => ModelRequest<Raw>,
  check: (raw: Raw) => { proposal: T; findings: ValidationIssue[] },
  maxAttempts = MAX_ATTEMPTS
): Promise<StepResult<T>> {
  const attempts: Attempt<T>[] = [];
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let feedback: ValidationIssue[] = [];

  for (let i = 0; i < maxAttempts; i++) {
    let result: ModelResult<Raw>;
    try {
      result = await model.parse(build(feedback));
    } catch (err) {
      return { error: `The model call failed: ${(err as Error).message}. Retry.` };
    }
    if ("error" in result) return { error: result.error };
    usage.inputTokens += result.usage.inputTokens;
    usage.outputTokens += result.usage.outputTokens;
    const checked = check(result.output);
    attempts.push(checked);
    feedback = checked.findings;
    if (!checked.findings.some((f) => f.severity === "error")) break;
  }

  const last = attempts[attempts.length - 1];
  return { proposal: last.proposal, findings: last.findings, attempts, usage };
}
