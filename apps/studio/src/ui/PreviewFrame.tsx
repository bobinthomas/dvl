import { useState } from "react";

/**
 * Isolated visual preview rendered inside a strictly sandboxed iframe
 * (`sandbox=""` disables scripts, forms, navigation, and storage access).
 */
export function PreviewFrame({ title, html, height = 170 }: { title: string; html: string; height?: number }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="preview-box">
      <div className="preview-head">
        <span className="panel-label" style={{ marginBottom: 0 }}>Sandbox preview</span>
        <button type="button" className="btn small" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide preview" : "Show preview"}
        </button>
      </div>
      {open && (
        <iframe
          className="preview-frame"
          sandbox=""
          title={title}
          srcDoc={html}
          style={{ height }}
        />
      )}
    </div>
  );
}
