import { Command } from "commander";
import { CLI_COMMAND } from "@dvl/core";
import { runValidate } from "./commands/validate.js";
import { runBuild } from "./commands/build.js";
import { runCheck } from "./commands/check.js";
import { runChangelog } from "./commands/changelog.js";

const program = new Command();
program.name(CLI_COMMAND).description("Checks Figma, React, React Native and docs against one component contract");

program
  .command("validate [component]")
  .description("Validate one or every component spec against the schema, tokens, and governance rules")
  .action((component: string | undefined) => {
    const ok = runValidate(component, { cwd: process.cwd() });
    process.exitCode = ok ? 0 : 1;
  });

program
  .command("build [component]")
  .description("Validate, then generate React output for one or every component into generated/")
  .action(async (component: string | undefined) => {
    const ok = await runBuild(component, { cwd: process.cwd() });
    process.exitCode = ok ? 0 : 1;
  });

program
  .command("check [component]")
  .description("Sync gate: fail if generated/ doesn't match what `build` would produce right now")
  .action(async (component: string | undefined) => {
    const ok = await runCheck(component, { cwd: process.cwd() });
    process.exitCode = ok ? 0 : 1;
  });

program
  .command("changelog <component>")
  .description("Governance gate: derive the semver bump from the spec diff and require it to match, then write the changelog")
  .option("--base <ref>", "git ref to diff the working-tree spec against", "HEAD")
  .action((component: string, cmdOptions: { base: string }) => {
    const ok = runChangelog(component, { cwd: process.cwd(), base: cmdOptions.base });
    process.exitCode = ok ? 0 : 1;
  });

program.parse();
