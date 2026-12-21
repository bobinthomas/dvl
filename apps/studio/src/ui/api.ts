import type { ComponentSpec } from "@dvl/core/schema";
import type { TokenTree } from "@dvl/core/tokens";
import type { AgentResponse, AgentStreamEvent, StepResult, ValidationIssue } from "../core/types.js";
import { replayAgentStream, replayCall, isRecording, record } from "./replay.js";
import { settingsHeaders } from "./settings.js";

/** A key is missing or was rejected: the app reopens the setup screen with this message. */
export class AuthError extends Error {}

export class ApiError extends Error {
  constructor(message: string, readonly findings: ValidationIssue[] = []) {
    super(message);
  }
}

export async function api<T>(path: string, body: unknown, extraHeaders?: Record<string, string>): Promise<T> {
  const replayed = replayCall<T>(path);
  if (replayed) return replayed;

  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...settingsHeaders(), ...extraHeaders },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Couldn't reach the Studio server. Check the connection and retry.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; findings?: ValidationIssue[] };
  if (res.status === 401) throw new AuthError(data.error ?? "A key is missing or was rejected.");
  if (!res.ok) throw new ApiError(data.error ?? `The server returned ${res.status}.`, data.findings);
  if (isRecording()) record(path, data);
  return data;
}

/**
 * Calls POST /api/agent with SSE streaming so each trace entry renders as soon
 * as its turn finishes. Falls back transparently if the server returns JSON.
 */
export async function streamAgent(
  body: unknown,
  onEvent: (event: AgentStreamEvent) => void
): Promise<AgentResponse> {
  const replayed = replayAgentStream(onEvent);
  if (replayed) return replayed;

  let res: Response;
  try {
    res = await fetch("/api/agent", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        ...settingsHeaders(),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Couldn't reach the Studio server. Check the connection and retry.");
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !contentType.includes("text/event-stream") || !res.body) {
    const data = (await res.json().catch(() => ({}))) as AgentResponse & { error?: string; findings?: ValidationIssue[] };
    if (res.status === 401) throw new AuthError(data.error ?? "A key is missing or was rejected.");
    if (!res.ok) throw new ApiError(data.error ?? `The server returned ${res.status}.`, data.findings);
    if (isRecording()) record("agent", data);
    onEvent({ type: "done", response: data });
    return data;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResponse: AgentResponse | undefined;
  let streamError: string | undefined;

  const processChunk = (block: string) => {
    for (const line of block.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      let event: AgentStreamEvent;
      try {
        event = JSON.parse(payload) as AgentStreamEvent;
      } catch {
        continue;
      }
      onEvent(event);
      if (event.type === "done") finalResponse = event.response;
      if (event.type === "error") streamError = event.error;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      processChunk(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
    }
  }
  if (buffer.trim()) processChunk(buffer);
  if (streamError) throw new ApiError(streamError);
  if (!finalResponse) throw new ApiError("The agent stream ended before finishing. Retry.");
  if (isRecording()) record("agent", finalResponse);
  return finalResponse;
}

export type StepResponse<T> = StepResult<T> & { calls: number };

export interface ContractResponse {
  specs: ComponentSpec[];
  tokens: TokenTree;
  ref: string;
}
