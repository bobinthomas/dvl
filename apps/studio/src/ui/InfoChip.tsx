import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * Interactive header chip that opens a compact "what is this?" popover on
 * click, hover, or keyboard focus. Works cleanly on both desktop and mobile.
 */
export function InfoChip({ label, title, children }: { label: ReactNode; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onOutside = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onOutside);
    };
  }, [open]);

  return (
    <span
      ref={wrapRef}
      className="info-chip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="chip muted info-chip"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
      </button>
      {open && (
        <div id={panelId} role="tooltip" className="info-popover">
          <strong>{title}</strong>
          <div className="info-popover-body">{children}</div>
        </div>
      )}
    </span>
  );
}
