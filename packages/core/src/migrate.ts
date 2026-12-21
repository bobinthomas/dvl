import { SCHEMA_VERSION } from "./schema.js";

export type MigrationOutcome =
  | { status: "migrated"; text: string; from: 1 }
  | { status: "current" }
  | { status: "error"; message: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The object a v1 spec becomes in v2: every v1 field kept as is, `schemaVersion` added first. */
export function migrateSpecObject(v1: Record<string, unknown>): Record<string, unknown> {
  return { schemaVersion: SCHEMA_VERSION, ...v1 };
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]));
  }
  return value;
}

/**
 * Migrates spec file text from v1 to v2 (FR-CON-02). v1 to v2 only adds
 * fields, so the migration inserts `"schemaVersion": 2` as the first key and
 * leaves the rest of the text, including hand formatting, untouched. The
 * result is parsed back and compared with `migrateSpecObject` so a text edit
 * can never lose or change data.
 */
export function migrateSpecText(text: string): MigrationOutcome {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    return { status: "error", message: `invalid JSON — ${(err as Error).message}` };
  }
  if (!isPlainObject(raw)) return { status: "error", message: "a spec must be a JSON object" };
  if (raw.schemaVersion === SCHEMA_VERSION) return { status: "current" };
  if (raw.schemaVersion !== undefined) {
    return { status: "error", message: `unknown schemaVersion ${JSON.stringify(raw.schemaVersion)}` };
  }

  const open = text.indexOf("{");
  const firstKey = /\n([ \t]*)"/.exec(text.slice(open));
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const migrated =
    Object.keys(raw).length === 0
      ? `${text.slice(0, open)}{ "schemaVersion": ${SCHEMA_VERSION} }${text.slice(text.indexOf("}", open) + 1)}`
      : firstKey
        ? `${text.slice(0, open + 1)}${eol}${firstKey[1]}"schemaVersion": ${SCHEMA_VERSION},${text.slice(open + 1).replace(/^\r?\n/, eol)}`
        : `${text.slice(0, open + 1)} "schemaVersion": ${SCHEMA_VERSION},${text.slice(open + 1)}`;

  const check = JSON.parse(migrated) as unknown;
  if (!deepEqual(check, migrateSpecObject(raw))) {
    return { status: "error", message: "migration would change data; left untouched" };
  }
  return { status: "migrated", text: migrated, from: 1 };
}

/** Brings a parsed spec object of any known version up to the current one, in memory. Used to diff against old git refs. */
export function upgradeSpecObject(raw: unknown): unknown {
  if (isPlainObject(raw) && raw.schemaVersion === undefined) return migrateSpecObject(raw);
  return raw;
}
