/**
 * The product's working name, in every form it takes. "dvl" is a placeholder
 * until the real name is chosen (FR-REPO-11): renaming means editing this file
 * plus the package manifests and the `@dvl/` import scope, nothing else.
 * A test fails if the working name appears in source anywhere outside here.
 */
export const PRODUCT_NAME = "DS Studio";

/** The CLI binary. */
export const CLI_COMMAND = "dvl";

/** The config file a project keeps at its root. */
export const CONFIG_FILE = "dvl.config.json";

/** Prefix of every rule ID, e.g. `DVL-S001`. */
export const RULE_PREFIX = "DVL";

/** URI scheme of MCP resources, e.g. `dvl://components/button`. */
export const MCP_URI_SCHEME = "dvl";

/** Comment directive that suppresses the next line's finding. */
export const IGNORE_DIRECTIVE = `${CLI_COMMAND}-ignore-next-line`;

/** Builds a rule ID from a surface letter and number: `ruleId("S", 1)` is `DVL-S001`. */
export function ruleId(surface: string, n: number): string {
  return `${RULE_PREFIX}-${surface}${String(n).padStart(3, "0")}`;
}

/** Environment variable that turns on stack traces for internal errors. */
export const DEBUG_ENV = `${RULE_PREFIX}_DEBUG`;
