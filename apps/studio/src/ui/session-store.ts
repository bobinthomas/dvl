import { useCallback, useEffect, useState } from "react";
import { CLI_COMMAND } from "@dvl/core/brand";
import type { Decision, Session } from "../core/types.js";
import { isReplay } from "./replay.js";

/** A replay never touches a real session: it uses its own key and always starts fresh. */
export const SESSION_KEY = `${CLI_COMMAND}-studio-session${isReplay() ? "-replay" : ""}`;

export type Stage = "request" | "breakdown" | "match" | "build" | "handoff";

/** What the browser keeps: the session itself, where the person is, and the last step response so a reload resumes. */
export interface Saved {
  session: Session;
  stage: Stage;
  /** Index into the build queue during the build stage. */
  cursor: number;
  pending?: unknown;
  prUrl?: string;
}

export function newSession(): Saved {
  const id = Math.random().toString(36).slice(2, 10);
  return {
    session: { id, title: "", request: "", needs: [], matches: {}, trees: {}, specs: {}, log: [], calls: 0 },
    stage: "request",
    cursor: 0,
  };
}

function load(): Saved {
  try {
    const raw = isReplay() ? null : localStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw) as Saved;
  } catch {
    /* storage blocked or corrupt: start fresh */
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
