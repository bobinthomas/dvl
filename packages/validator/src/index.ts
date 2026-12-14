import { readFileSync } from "node:fs";
import { loadTokens } from "@dvl/core";
import type { ValidationResult } from "./issue.js";
import { validateSpec } from "./browser.js";

/** Everything browser clients get, plus the file-system helper below. */
export * from "./browser.js";

/**
 * Runs every validation rule against one spec file. This is the gate: if
 * any rule fails, nothing downstream generates. Every issue names the
 * file, a JSON pointer into the spec, and what to do about it.
 */
export function validateSpecFile(specPath: string, tokensPath: string): ValidationResult {
  const raw: unknown = JSON.parse(readFileSync(specPath, "utf-8"));
  return validateSpec(raw, loadTokens(tokensPath), specPath);
}
