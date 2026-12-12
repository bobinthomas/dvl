import recording from "../../fixtures/replay/demo-session.json";

/**
 * Offline demo. With ?replay=demo every API call is answered from a recorded
 * session, in order per endpoint, after a short delay so it reads like a live
 * run. Nothing goes to the model or GitHub. With ?record=1, a live session's
 * responses are kept so they can be exported as the next recording.
 */

export interface Recording {
  title: string;
  request: string;
  calls: { path: string; data: unknown }[];
}

const DELAY_MS = 600;
let cursors: Record<string, number> = {};
const recorded: Recording = { title: "", request: "", calls: [] };

function params(): URLSearchParams {
  return new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
}

export function isReplay(): boolean {
  return params().get("replay") === "demo";
}

export function isRecording(): boolean {
  return params().get("record") === "1";
}

/** Tests start from the first recorded response. */
export function resetReplay(): void {
  cursors = {};
}

export function replayRequest(): { title: string; request: string } {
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
