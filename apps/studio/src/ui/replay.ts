import agentRecording from "../../fixtures/replay/agent-session.json";
import recording from "../../fixtures/replay/demo-session.json";
import type { AgentResponse, AgentStreamEvent } from "../core/types.js";

/**
 * Offline demos. With ?replay=demo every API call is answered from a recorded
 * manual session, in order per endpoint, after a short delay so it reads like
 * a live run. With ?replay=agent the agent loop streams a recorded run with a
 * checker rejection, a clarifying question, and a new-spec gate. Nothing goes
 * to the model or GitHub. With ?record=1, a live session's responses are kept
 * so they can be exported as the next recording.
 */

export type ReplayMode = "demo" | "agent";

export interface Recording {
  title: string;
  request: string;
  calls: { path: string; data: unknown }[];
}

const DELAY_MS = 600;
const TRACE_DELAY_MS = 450;
let cursors: Record<string, number> = {};
const recorded: Recording = { title: "", request: "", calls: [] };

function params(): URLSearchParams {
  return new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
}

export function replayMode(): ReplayMode | undefined {
  const mode = params().get("replay");
  if (mode === "demo" || mode === "agent") return mode;
  return undefined;
}

export function isReplay(): boolean {
  return replayMode() !== undefined;
}

export function isAgentReplay(): boolean {
  return replayMode() === "agent";
}

export function isRecording(): boolean {
  return params().get("record") === "1";
}

/** Tests start from the first recorded response. */
export function resetReplay(): void {
  cursors = {};
}

export function replayRequest(): { title: string; request: string } {
  if (isAgentReplay()) return { title: agentRecording.title, request: agentRecording.request };
  return { title: recording.title, request: recording.request };
}

export function replayCall<T>(path: string): Promise<T> | undefined {
  if (!isReplay()) return undefined;
  const all = (recording as Recording).calls.filter((c) => c.path === path);
  // The contract is read once per page load and again on a new session, so it never advances.
  const i = path === "contract" ? 0 : cursors[path] ?? 0;
  cursors[path] = i + 1;
  return new Promise<T>((resolve, reject) =>
    setTimeout(() => {
      if (i < all.length) resolve(structuredClone(all[i].data) as T);
      else reject(new Error(`The recording has no more responses for "${path}". Start a new session to replay it again.`));
    }, path === "contract" ? 0 : DELAY_MS)
  );
}

/** Replays a recorded agent run as live trace events followed by the final response. */
export function replayAgentStream(onEvent: (event: AgentStreamEvent) => void): Promise<AgentResponse> | undefined {
  if (!isAgentReplay()) return undefined;
  const runs = agentRecording.runs as unknown as AgentResponse[];
  const i = cursors.agent ?? 0;
  cursors.agent = i + 1;
  if (i >= runs.length) {
    return Promise.reject(new Error('The recording has no more responses for "agent". Start a new session to replay it again.'));
  }
  const run = structuredClone(runs[i]);
  return new Promise<AgentResponse>((resolve) => {
    let idx = 0;
    const emitNext = () => {
      if (idx < run.trace.length) {
        const entry = run.trace[idx++];
        onEvent({ type: "trace", entry });
        setTimeout(emitNext, TRACE_DELAY_MS);
      } else {
        onEvent({ type: "done", response: run });
        resolve(run);
      }
    };
    setTimeout(emitNext, TRACE_DELAY_MS);
  });
}

export function record(path: string, data: unknown): void {
  recorded.calls.push({ path, data });
}

export function setRecordedRequest(title: string, request: string): void {
  recorded.title = title;
  recorded.request = request;
}

export function exportRecording(): void {
  const blob = new Blob([JSON.stringify(recorded, null, 2) + "\n"], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "demo-session.json";
  a.click();
  URL.revokeObjectURL(a.href);
}
