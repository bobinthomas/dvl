import { readFileSync, writeFileSync } from "node:fs";
import { findSpecFiles, loadProjectConfig, migrateSpecText } from "@dvl/core";

export interface MigrateSpecOptions {
  cwd: string;
  dryRun?: boolean;
}

/** `migrate-spec`: converts every v1 spec under the components folder to v2 in place (FR-CLI-08). */
export function runMigrateSpec(options: MigrateSpecOptions): boolean {
  const { componentsDir } = loadProjectConfig(options.cwd);
  const specPaths = findSpecFiles(componentsDir);
  if (specPaths.length === 0) {
    console.error(`no specs found under ${componentsDir}`);
    return false;
  }

  let ok = true;
  for (const specPath of specPaths) {
    const outcome = migrateSpecText(readFileSync(specPath, "utf-8"));
    if (outcome.status === "error") {
      ok = false;
      console.error(`FAIL      ${specPath}: ${outcome.message}`);
    } else if (outcome.status === "current") {
      console.log(`CURRENT   ${specPath}`);
    } else {
      if (!options.dryRun) writeFileSync(specPath, outcome.text, "utf-8");
      console.log(`${options.dryRun ? "WOULD MIGRATE" : "MIGRATED"}  ${specPath} (v${outcome.from} -> v2)`);
    }
  }
  return ok;
}
