import { CLI_COMMAND } from "@dvl/core/brand";
import type { ComponentSpec } from "@dvl/core/schema";
import type { TokenTree } from "@dvl/core/tokens";
import type { StepResult, ValidationIssue } from "../core/types.js";
import { replayCall, isRecording, record } from "./replay.js";

const PASSCODE_KEY = `${CLI_COMMAND}-studio-passcode`;
let memoryPasscode = "";

export function getPasscode(): string {
  try {
    return sessionStorage.getItem(PASSCODE_KEY) ?? memoryPasscode;
  } catch {
    return memoryPasscode;
  }
}

export function setPasscode(value: string): void {
  memoryPasscode = value;
  try {
    if (value) sessionStorage.setItem(PASSCODE_KEY, value);
    else sessionStorage.removeItem(PASSCODE_KEY);
  } catch {
    /* storage blocked: keep it in memory */
  }
}

/** The server rejected the passcode: the app shows the passcode screen again. */
export class AuthError extends Error {}

export class ApiError extends Error {
  constructor(message: string, readonly findings: ValidationIssue[] = []) {
    super(message);
  }
}

export async function api<T>(path: string, body: unknown): Promise<T> {
  const replayed = replayCall<T>(path);
  if (replayed) return replayed;

  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-studio-passcode": getPasscode() },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Couldn't reach the Studio server. Check the connection and retry.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; findings?: ValidationIssue[] };
  if (res.status === 401) {
    setPasscode("");
    throw new AuthError(data.error ?? "Wrong passcode.");
  }
  if (!res.ok) throw new ApiError(data.error ?? `The server returned ${res.status}.`, data.findings);
  if (isRecording()) record(path, data);
  return data;
}

export type StepResponse<T> = StepResult<T> & { calls: number };

export interface ContractResponse {
  specs: ComponentSpec[];
  tokens: TokenTree;
  ref: string;
}
