import { existsSync } from "node:fs";
import { relative } from "node:path";
import { findSpecFiles, loadProjectConfig, specPathForId } from "@dvl/core";
import { validateSpecFile, formatResult, formatResultsJson, type ValidationResult } from "@dvl/validator";

export type OutputFormat = "text" | "json";

export interface ValidateOptions {
  cwd: string;
  /** Defaults to text in a terminal and json otherwise (PRD section 8.2). */
  format?: OutputFormat;
  /** Where output goes; injectable for tests. */
  write?: (line: string) => void;
}

export function defaultFormat(): OutputFormat {
  return process.stdout.isTTY ? "text" : "json";
}

/** Paths in output are repo-relative with forward slashes on every OS. */
function relativeResult(root: string, result: ValidationResult): ValidationResult {
  const rel = (p: string) => relative(root, p).split("\\").join("/");
  return { ...result, file: rel(result.file), issues: result.issues.map((i) => ({ ...i, file: rel(i.file) })) };
}

/** Validates the named specs, or every spec in the components folder when none are named. Returns true iff all valid. */
export function runValidate(ids: string[], options: ValidateOptions): boolean {
  const { root, componentsDir, tokensPath } = loadProjectConfig(options.cwd);
  const format = options.format ?? defaultFormat();
  const write = options.write ?? ((line: string) => console.log(line));

  const missing = ids.filter((id) => !existsSync(specPathForId(componentsDir, id)));
  if (missing.length > 0) {
    for (const id of missing) console.error(`no spec found for "${id}" at ${specPathForId(componentsDir, id)}`);
    return false;
  }
  const specPaths = ids.length > 0 ? ids.map((id) => specPathForId(componentsDir, id)) : findSpecFiles(componentsDir).sort();

  if (specPaths.length === 0) {
    console.error(`no specs found under ${componentsDir}`);
    return false;
  }

  const results = specPaths.map((specPath) => relativeResult(root, validateSpecFile(specPath, tokensPath)));
  if (format === "json") {
    write(formatResultsJson(results));
  } else {
    for (const result of results) write(formatResult(result));
  }
  return results.every((r) => r.valid);
}
