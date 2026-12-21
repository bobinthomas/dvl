import { useCallback, useEffect, useState } from "react";
import { CLI_COMMAND } from "@dvl/core/brand";
import type { AgentAnswer, AgentTraceEntry, Decision, DesignRecord, Session } from "../core/types.js";
import { isAgentReplay, isReplay, replayRequest } from "./replay.js";

/** A replay never touches a real session: it uses its own key and always starts fresh. */
export const SESSION_KEY = `${CLI_COMMAND}-studio-session${isReplay() ? "-replay" : ""}`;

export type Stage = "request" | "breakdown" | "match" | "verify" | "create" | "design" | "handoff";

/** What the last agent run and its questions left behind. */
export interface SavedAgent {
  trace: AgentTraceEntry[];
  /** Set while the agent waits for an answer. */
  question?: string;
  answers: AgentAnswer[];
  message?: string;
}

/** What the browser keeps: the session itself, where the person is, and the last step response so a reload resumes. */
export interface Saved {
  session: Session;
  stage: Stage;
  /** Index into the verify queue (reuse and compose needs) during the verify stage. */
  cursor: number;
  /** Index into the create queue (gap needs) during the create stage. */
  createCursor: number;
  pending?: unknown;
  prUrl?: string;
  agent?: SavedAgent;
}

export function newSession(): Saved {
  const id = Math.random().toString(36).slice(2, 10);
  const seed = isAgentReplay() ? replayRequest() : { title: "", request: "" };
  return {
    session: { id, title: seed.title, request: seed.request, needs: [], matches: {}, trees: {}, specs: {}, designs: {}, log: [], calls: 0 },
    stage: "request",
    cursor: 0,
    createCursor: 0,
  };
}

const STAGES: Stage[] = ["request", "breakdown", "match", "verify", "create", "design", "handoff"];
/** Sessions saved before the gap needs got their own stage used "build" for verify and create. */
const LEGACY_STAGES: Record<string, Stage> = { build: "verify" };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A stored or imported session, or undefined when it isn't one. Never trusts the shape. */
export function parseSaved(text: string): Saved | undefined {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObj(v) || !isObj(v.session) || typeof v.cursor !== "number") return undefined;
  const stage = LEGACY_STAGES[String(v.stage)] ?? (v.stage as Stage);
  if (!STAGES.includes(stage)) return undefined;
  const s = v.session;
  const ok =
    typeof s.id === "string" && typeof s.title === "string" && typeof s.request === "string" && typeof s.calls === "number" &&
    Array.isArray(s.needs) && Array.isArray(s.log) && isObj(s.matches) && isObj(s.trees) && isObj(s.specs);
  if (!ok) return undefined;
  const session = s as unknown as Session;
  const rawAgent = v.agent;
  const agent: SavedAgent | undefined = isObj(rawAgent)
    ? {
        trace: Array.isArray(rawAgent.trace) ? (rawAgent.trace as AgentTraceEntry[]) : [],
        answers: Array.isArray(rawAgent.answers) ? (rawAgent.answers as AgentAnswer[]) : [],
        ...(typeof rawAgent.question === "string" ? { question: rawAgent.question } : {}),
        ...(typeof rawAgent.message === "string" ? { message: rawAgent.message } : {}),
      }
    : undefined;
  return {
    ...(v as unknown as Saved),
    stage,
    createCursor: typeof v.createCursor === "number" ? v.createCursor : 0,
    ...(agent ? { agent } : { agent: undefined }),
    // Sessions saved before the designer stage had no designs: an empty record is the safe reading.
    session: { ...session, designs: isObj(s.designs) ? (s.designs as Record<string, DesignRecord>) : {} },
  };
}

function load(): Saved {
  try {
    const raw = isReplay() ? null : localStorage.getItem(SESSION_KEY);
    const saved = raw ? parseSaved(raw) : undefined;
    if (saved) return saved;
  } catch {
    /* storage blocked: start fresh */
  }
  return newSession();
}

/** Session state that survives a reload where storage works, and lives in memory where it doesn't. */
export function useSession() {
  const [saved, setSaved] = useState<Saved>(load);

  useEffect(() => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(saved));
    } catch {
      /* memory only */
    }
  }, [saved]);

  const update = useCallback((fn: (s: Saved) => Saved) => setSaved((prev) => fn(prev)), []);
  const decide = useCallback(
    (d: Decision, change: (s: Saved) => Saved = (s) => s) =>
      setSaved((prev) => change({ ...prev, session: { ...prev.session, log: [...prev.session.log, d] } })),
    []
  );
  const reset = useCallback(() => setSaved(newSession()), []);
  const replace = useCallback((s: Saved) => setSaved(s), []);

  return { saved, update, decide, reset, replace };
}
