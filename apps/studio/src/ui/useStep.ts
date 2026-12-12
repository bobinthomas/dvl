import { useCallback, useState } from "react";
import { isError, type StepResult, type Usage } from "../core/types.js";
import { ApiError, AuthError, api, type StepResponse } from "./api.js";
import type { Saved } from "./session-store.js";

export interface StepCall<T> {
  /** The latest successful response for this step, or undefined before the first call. */
  result: Exclude<StepResult<T>, { error: string }> | undefined;
  error: string | undefined;
  busy: boolean;
  run: (body: Record<string, unknown>, note?: string) => Promise<StepResponse<T> | undefined>;
}

/**
 * Calls one step endpoint. The response is kept in `saved.pending`, so a
 * reload shows the same proposal instead of paying for a new one.
 */
export function useStep<T>(
  path: string,
  /** Identifies whose proposal this is (the step, plus the need for per-need steps). */
  key: string,
  saved: Saved,
  update: (fn: (s: Saved) => Saved) => void,
  onUsage: (u: Usage) => void,
  onAuth: (message?: string) => void
): StepCall<T> {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const pending = saved.pending as (StepResponse<T> & { key?: string }) | undefined;
  const result = pending && pending.key === key && !isError(pending) ? (pending as StepCall<T>["result"]) : undefined;

  const run = useCallback(
    async (body: Record<string, unknown>, note?: string) => {
      setBusy(true);
      setError(undefined);
      try {
        const res = await api<StepResponse<T>>(path, { ...body, note, calls: saved.session.calls });
        update((s) => ({ ...s, session: { ...s.session, calls: res.calls }, pending: isError(res) ? s.pending : { ...res, key } }));
        if (isError(res)) setError(res.error);
        else onUsage(res.usage);
        return res;
      } catch (err) {
        if (err instanceof AuthError) onAuth(err.message);
        setError(err instanceof ApiError || err instanceof AuthError ? err.message : String(err));
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [path, key, saved.session.calls, update, onUsage, onAuth]
  );

  return { result, error, busy, run };
}
