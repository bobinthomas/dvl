/**
 * Derives the published JSON Schemas from the Zod schemas — never the other
 * way round. Run via `pnpm schema:emit`. The output files are generated;
 * hand-editing them is pointless, the next emit overwrites them.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { ZodTypeAny } from "zod";
import { ComponentSpecSchema } from "./schema.js";
import { ProjectConfigSchema } from "./config.js";

const here = dirname(fileURLToPath(import.meta.url));
const schemasDir = join(here, "..", "..", "..", "schemas");

function emit(schema: ZodTypeAny, name: string, file: string, source: string): void {
  const output = {
    $comment: `GENERATED FILE. Source: ${source}. Run \`pnpm schema:emit\` to regenerate. Do not hand-edit.`,
    ...zodToJsonSchema(schema, { name, $refStrategy: "none" }),
  };
  const outPath = join(schemasDir, file);
  writeFileSync(outPath, JSON.stringify(output, null, 2) + "\n", "utf-8");
  console.log(`wrote ${outPath}`);
}

emit(ComponentSpecSchema, "ComponentSpec", "component.schema.json", "packages/core/src/schema.ts");
emit(ProjectConfigSchema, "ProjectConfig", "config.schema.json", "packages/core/src/config.ts");
