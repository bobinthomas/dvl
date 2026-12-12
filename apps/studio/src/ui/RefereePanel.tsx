import { PRODUCT_NAME } from "@dvl/core/brand";
import type { ValidationIssue } from "../core/types.js";

/** What the deterministic checker found. Errors block approval; warnings are shown but don't. */
export function RefereePanel({ findings }: { findings: ValidationIssue[] }) {
  const errors = findings.filter((f) => f.severity === "error").length;
  return (
    <div className={`panel referee ${errors > 0 ? "has-errors" : "clean"}`}>
      <div className="panel-label">
        {PRODUCT_NAME} check
        <span className={`chip ${errors > 0 ? "bad" : "good"}`}>{errors > 0 ? `${errors} error${errors === 1 ? "" : "s"}` : "pass"}</span>
      </div>
      {findings.length === 0 ? (
        <p className="all-clear">{PRODUCT_NAME}: all checks pass</p>
      ) : (
        <ul className="findings">
          {findings.map((f, i) => (
            <li key={i} className={f.severity}>
              <div className="finding-head">
                <code className="rule">{f.rule}</code>
                <code className="pointer">{f.pointer}</code>
                <span className="sev">{f.severity}</span>
              </div>
              <p>{f.message}</p>
              <p className="fix">Fix: {f.fix}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
