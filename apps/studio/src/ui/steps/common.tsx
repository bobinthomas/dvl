import { useEffect, useRef, type ReactNode } from "react";

/** Shown while a model call runs, so a demo never sits on a silent wait. */
export function Working({ what }: { what: string }) {
  return (
    <div className="working" role="status">
      <span className="spinner" aria-hidden />
      {what}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      <p>{message}</p>
      {onRetry && <button className="btn" onClick={onRetry}>Retry</button>}
    </div>
  );
}

/** Runs `start` once when the step opens with nothing to show yet. */
export function useAutoStart(shouldStart: boolean, start: () => void) {
  const started = useRef(false);
  useEffect(() => {
    if (shouldStart && !started.current) {
      started.current = true;
      start();
    }
  }, [shouldStart, start]);
}

export function JsonEditor({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="json-editor">
      <span>{label}</span>
      <textarea spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} rows={18} />
    </label>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return <pre className="code">{children}</pre>;
}
