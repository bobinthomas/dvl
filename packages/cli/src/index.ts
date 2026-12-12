import { readFileSync } from "node:fs";
import { Command, CommanderError, Option } from "commander";
import { CLI_COMMAND, ConfigError, DEBUG_ENV } from "@dvl/core";
import { runValidate, type OutputFormat } from "./commands/validate.js";
import { runBuild } from "./commands/build.js";
import { runCheck } from "./commands/check.js";
import { runChangelog } from "./commands/changelog.js";
import { runMigrateSpec } from "./commands/migrate-spec.js";

/** Exit codes from PRD section 8.2: 0 clean, 1 findings, 2 usage or config error. */
async function run(action: () => boolean | Promise<boolean>): Promise<void> {
  try {
    process.exitCode = (await action()) ? 0 : 1;
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exitCode = 2;
      return;
    }
    throw err;
  }
}

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf-8")) as { version: string };

const program = new Command();
program
  .name(CLI_COMMAND)
  .description("Checks Figma, React, React Native and docs against one component contract")
  .version(pkg.version)
  // Set before subcommands are added so they inherit it. Usage errors exit 2; help and --version exit 0.
  .exitOverride();

program
  .command("validate [component]")
  .description("Run the spec rules against one or every component spec")
  .addOption(new Option("--format <format>", "output format").choices(["text", "json"]))
  .action((component: string | undefined, cmdOptions: { format?: OutputFormat }) =>
    run(() => runValidate(component, { cwd: process.cwd(), format: cmdOptions.format }))
  );

program
  .command("build [component]")
  .description("Validate, then generate React output for one or every component into the output folder")
  .action((component: string | undefined) => run(() => runBuild(component, { cwd: process.cwd() })));

program
  .command("check [component]")
  .description("Sync gate: fail if generated output doesn't match what `build` would produce right now")
  .action((component: string | undefined) => run(() => runCheck(component, { cwd: process.cwd() })));

program
  .command("changelog <component>")
  .description("Governance gate: derive the semver bump from the spec diff and require it to match, then write the changelog")
  .option("--base <ref>", "git ref to diff the working-tree spec against", "HEAD")
  .action((component: string, cmdOptions: { base: string }) =>
    run(() => runChangelog(component, { cwd: process.cwd(), base: cmdOptions.base }))
  );

program
  .command("migrate-spec")
  .description("Convert v1 specs to schema v2 in place")
  .option("--dry-run", "report what would change without writing")
  .action((cmdOptions: { dryRun?: boolean }) => run(() => runMigrateSpec({ cwd: process.cwd(), dryRun: cmdOptions.dryRun })));

program.parseAsync().catch((err: unknown) => {
  if (err instanceof CommanderError) {
    process.exitCode = err.exitCode === 0 ? 0 : 2;
    return;
  }
  console.error(process.env[DEBUG_ENV] === "1" ? err : (err as Error).message);
  process.exitCode = 3;
});
