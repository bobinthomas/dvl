import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { CONFIG_FILE, RULE_PREFIX } from "./brand.js";

/**
 * The project config (FR-CON-04). Only `components` and `tokens` are
 * required; everything else has a default, so a two-line config is valid.
 */

const PackageTargetSchema = z.object({
  react: z.string().min(1).optional(),
  reactNative: z.string().min(1).optional(),
});

export const GenerateConfigSchema = z
  .object({
    outDir: z.string().min(1).default("generated"),
    react: z.boolean().default(true),
    reactNative: z.boolean().default(true),
    stories: z.boolean().default(true),
    /** Conformance and native smoke tests. Not in the PRD's example; kept because `build` emits them today. */
    tests: z.boolean().default(true),
    docs: z.boolean().default(true),
  })
  .strict();

export const CheckConfigSchema = z
  .object({
    code: z
      .object({
        include: z.array(z.string()).default(["**/*.{ts,tsx}"]),
        exclude: z.array(z.string()).default([]),
      })
      .strict()
      .optional(),
    impl: PackageTargetSchema.strict().optional(),
    figma: z.object({ fileKey: z.string().min(1) }).strict().optional(),
  })
  .strict();

export const ExportsConfigSchema = z
  .object({
    codeConnect: z.boolean().default(false),
    designMd: z.boolean().default(false),
    dtcg: z.boolean().default(false),
    shadcn: z.boolean().default(false),
  })
  .strict();

export const RuleSeveritySchema = z.enum(["error", "warn", "off"]);
export type RuleSeverity = z.infer<typeof RuleSeveritySchema>;

const RULE_ID = new RegExp(`^${RULE_PREFIX}-[A-Z]\\d{3}$`);

export const ProjectConfigSchema = z
  .object({
    $schema: z.string().optional(),
    /** Folder holding one `<id>/spec.json` per component, relative to the config file. */
    components: z.string().min(1),
    /** The DTCG token file, relative to the config file. */
    tokens: z.string().min(1),
    packages: PackageTargetSchema.strict().default({}),
    generate: GenerateConfigSchema.default({}),
    check: CheckConfigSchema.default({}),
    exports: ExportsConfigSchema.default({}),
    rules: z
      .record(z.string().regex(RULE_ID, `rule IDs look like ${RULE_PREFIX}-C007`), RuleSeveritySchema)
      .default({}),
  })
  .strict();

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

/** A parsed config plus the absolute paths every command needs. */
export interface ResolvedConfig {
  config: ProjectConfig;
  root: string;
  componentsDir: string;
  tokensPath: string;
  outDir: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function abs(root: string, p: string): string {
  return isAbsolute(p) ? p : join(root, p);
}

export function resolveConfig(root: string, config: ProjectConfig): ResolvedConfig {
  return {
    config,
    root,
    componentsDir: abs(root, config.components),
    tokensPath: abs(root, config.tokens),
    outDir: abs(root, config.generate.outDir),
  };
}

/** Reads and validates `<root>/<CONFIG_FILE>`. Throws ConfigError when it is missing or invalid. */
export function loadProjectConfig(root: string): ResolvedConfig {
  const path = join(root, CONFIG_FILE);
  if (!existsSync(path)) {
    throw new ConfigError(`no ${CONFIG_FILE} found in ${root}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf-8"));
  } catch (err) {
    throw new ConfigError(`${CONFIG_FILE}: invalid JSON — ${(err as Error).message}`);
  }
  const parsed = ProjectConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  /${i.path.join("/")}: ${i.message}`).join("\n");
    throw new ConfigError(`${CONFIG_FILE} is invalid:\n${details}`);
  }
  return resolveConfig(root, parsed.data);
}
