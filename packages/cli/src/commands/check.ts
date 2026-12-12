import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLI_COMMAND, loadProjectConfig, loadTokens } from "@dvl/core";
import { compileTokensToCss, generateReact } from "@dvl/generator-react";
import { generateReactNative } from "@dvl/generator-react-native";
import { generateStories } from "@dvl/generator-stories";
import { generateConformanceTests } from "@dvl/generator-tests";
import { idsToBuild, loadValidSpec } from "./build.js";

export interface CheckOptions {
  cwd: string;
}

interface Mismatch {
  file: string;
  reason: string;
}

function compareFile(diskPath: string, expected: string, mismatches: Mismatch[]): void {
  if (!existsSync(diskPath)) {
    mismatches.push({ file: diskPath, reason: `missing on disk — run \`${CLI_COMMAND} build\` to generate it` });
    return;
  }
  const actual = readFileSync(diskPath, "utf-8");
  if (actual !== expected) {
    mismatches.push({
      file: diskPath,
      reason:
        `on-disk content does not match what the spec generates — run \`${CLI_COMMAND} build\` to resync, or if this was a hand edit, revert it`,
    });
  }
}

/**
 * The sync gate: this is the whole thesis in executable form. Regenerates
 * everything into a scratch location without touching generated/, then
 * diffs byte-for-byte against what's actually committed. Any drift — a
 * hand edit, a spec change nobody rebuilt for — fails the check.
 */
export async function runCheck(id: string | undefined, options: CheckOptions): Promise<boolean> {
  const { cwd } = options;
  const { config, componentsDir, tokensPath, outDir } = loadProjectConfig(cwd);
  const ids = idsToBuild(cwd, id);
  if (ids.length === 0) {
    console.error(`no specs found under ${componentsDir}`);
    return false;
  }

  const tokens = loadTokens(tokensPath);
  const reactDir = join(outDir, "react");
  const nativeDir = join(outDir, "react-native");
  const storiesDir = join(outDir, "stories");
  const testsDir = join(outDir, "tests");
  const scratch = mkdtempSync(join(tmpdir(), "sync-check-"));
  const mismatches: Mismatch[] = [];
  let allSpecsValid = true;

  try {
    const expectedTokensCss = await compileTokensToCss(tokensPath, scratch);
    compareFile(join(reactDir, "tokens.css"), expectedTokensCss, mismatches);

    for (const componentId of ids) {
      const spec = loadValidSpec(cwd, componentId);
      if (!spec) {
        allSpecsValid = false;
        continue;
      }
      for (const file of generateReact(spec)) {
        compareFile(join(reactDir, file.filePath), file.contents, mismatches);
      }
      for (const file of generateReactNative(spec, tokens)) {
        compareFile(join(nativeDir, file.filePath), file.contents, mismatches);
      }
      if (config.generate.stories) {
        for (const file of generateStories(spec)) {
          compareFile(join(storiesDir, file.filePath), file.contents, mismatches);
        }
      }
      if (config.generate.tests) {
        for (const file of generateConformanceTests(spec)) {
          compareFile(join(testsDir, file.filePath), file.contents, mismatches);
        }
      }
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  for (const mismatch of mismatches) {
    console.error(`OUT OF SYNC  ${mismatch.file}`);
    console.error(`  ${mismatch.reason}`);
  }

  const ok = allSpecsValid && mismatches.length === 0;
  if (ok) {
    console.log(`IN SYNC  generated/ matches what \`${CLI_COMMAND} build\` produces for [${ids.join(", ")}]`);
  }
  return ok;
}
