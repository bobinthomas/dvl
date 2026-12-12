export type Severity = "error" | "warn";

/** A validation failure: which rule, exactly where it is, and what to do about it. */
export interface ValidationIssue {
  /** Rule ID such as `<prefix>-S003`; the prefix comes from core's brand module. */
  rule: string;
  severity: Severity;
  file: string;
  pointer: string;
  message: string;
  fix: string;
}

export interface ValidationResult {
  file: string;
  valid: boolean;
  issues: ValidationIssue[];
}

/** JSON Pointer (RFC 6901) from a Zod-style path array. */
export function toPointer(path: (string | number)[]): string {
  if (path.length === 0) return "/";
  return (
    "/" +
    path
      .map((seg) => String(seg).replace(/~/g, "~0").replace(/\//g, "~1"))
      .join("/")
  );
}

/** What a single rule reports; the validator adds the rule ID and severity. */
export type RuleFinding = Omit<ValidationIssue, "rule" | "severity">;
