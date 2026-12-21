# dvl PRD v1

Dec 11, 2026 · @Bobin

dvl v1 is an open-source CLI, GitHub Action and MCP server that checks Figma, React, React Native and docs against one machine-readable component contract, plus agent skills that write and stress that contract. This PRD covers the 12-week build from today's ds-platform repo to v1.0.

## 1. Overview

v1 ships in four releases over 12 weeks, and nothing in the CLI, Action or MCP server calls a model. Models run only inside the user's own agent, through skills that call dvl's deterministic tools. The Studio (section 12.5) is the one place a person drives that loop from a web page: it is a separate client that runs a model and asks dvl to check every proposal, and dvl itself never depends on it.

| Release | Weeks | What ships |
| --- | --- | --- |
| v0.2 Clean | 1 | Repo safe to publish, rename to dvl, schema v2 with migration, dependency upgrades |
| v0.3 Referee | 2 to 4 | `dvl` CLI with every check, rule IDs, JSON and SARIF output, GitHub Action, MCP server (local and remote), Prop scribe skill |
| v0.4 Interop | 5 to 8 | `dvl import` with the Conflict ledger, exports (Code Connect, DESIGN.md, DTCG), Figma builder through `use_figma`, variant gallery MCP App, conformance receipts |
| v1.0 Proof | 9 to 12 | Script stress test (web), shadcn registry export, documentation site, tagged release |

**How to build from this PRD with a coding agent**

1. Export this doc to Markdown and save it as `docs/PRD.md` in the repo.
2. Work one release at a time, in section order: repository changes (section 5), the contract (6), rules (7), then the surfaces that use them.
3. Every requirement has an ID such as `FR-CLI-03`. Put the ID in the commit message and in the name of the test that proves it.
4. A requirement is done when its acceptance line passes as an automated test, not when the code exists.

**Conventions used below.** Priority P0 must ship in its release, P1 should, P2 can slip to the next. "Contract" means the specs in `components/` plus `tokens/tokens.json`. "Surface" means one place the contract is implemented: Figma, React code, React Native code, or docs.

**Naming.** `dvl` is a working name, not the product name. Wherever this PRD says dvl (the CLI command, `dvl.config.json`, the `DVL-` rule prefix, `dvl://` resources, package and Action names), read it as a placeholder. FR-REPO-11 keeps all of them in one module so the final name is a one-file change.

## 2. Users and jobs

The primary user is a small design system team serving many product teams on React and React Native. The coding agent is a user too, and it has needs of its own.

| User | Job to be done | What dvl gives them |
| --- | --- | --- |
| Design system lead | Keep Figma, code and docs agreeing without reviewing every PR by hand | One contract, checks that block drift, semver derived from the diff |
| Design system engineer | Ship component changes safely across two runtimes | Conformance tests that run against any implementation, a sync gate, codemod-ready diffs |
| Product engineer | Use the system correctly without reading every doc | Editor and CI feedback that names the rule and the fix |
| Product designer | Build in Figma with components that match code | A Figma check, generated libraries, descriptions on every variant |
| Coding agent (Claude Code, Cursor, Codex) | Build UI from the system without inventing props or values | Small, exact MCP answers; a `check_usage` loop it can run until clean; a receipt it can attach to the PR |

**What the coding agent needs that people do not**

- Answers in a few kilobytes, not whole docs pages.
- Every error carries a machine-readable fix it can apply.
- The same question always gets the same answer, so its retries converge.

## 3. Goals, non-goals and success metrics

v1 succeeds if outside teams trust dvl enough to let it block their merges.

**Goals**

1. One contract is the reference for every surface, and every check cites the part of the contract it enforces.
2. Any implementation can be checked: generated, hand-written, agent-written or copied from a registry.
3. Agents get the contract in a form they use correctly on the first or second try.
4. A team can go from install to a green check on its own repo in under an hour.

**Non-goals for v1**

- No model calls inside dvl's own CLI, Action or server. The Studio (`apps/studio`) is a separate client that runs a model and calls dvl's checks; no package under `packages/` may depend on a model SDK (guarded by a test).
- No hosted runner, no event-driven agents (Figma inbox, Ready-for-dev reviewer, Migration shepherd). These are post-v1 and paid.
- No Angular, Vue or Web Components output.
- No visual regression engine. dvl reads other tools' results later; it does not take screenshots for diffs in v1.
- No replacement for Storybook or Figma. dvl feeds both.

**Success metrics**

| Metric | Target | When |
| --- | --- | --- |
| Outside repos running the Action on pull requests | 3 | End of week 8 |
| Time from `dvl init` to first green check on a fixture consumer repo | Under 60 minutes | v0.3 |
| Reported errors later suppressed as false positives | Under 5% | Measured from suppression comments, v0.4 onward |
| Enum values in the example components with approved guidance | 100% | v0.3 |
| `dvl check` on 1,000 consumer files on a GitHub-hosted Linux runner | Under 15 seconds | v0.3 |
| Paid setup engagements | 1 | End of week 12 |

## 4. Architecture

Everything reads one compiled contract; checks, generators, exports and the MCP server are independent consumers of it, and agents sit outside dvl, calling in.

&#91;embedded content: dvl v1 architecture · inputs, core, three consumers, three delivery paths\]

Read it top down: the contract compiles once in `core`, and checks, generators and the MCP server never talk to each other, only to `core`.

**Package layout (pnpm monorepo, TypeScript, ESM, Node 22)**

| Path | Comes from | Responsibility | Release |
| --- | --- | --- | --- |
| `packages/core` | `packages/core` | Schema v2, token resolution, selectors, legal combinations, `describeFacts`, the contract bundle | v0.2 |
| `packages/validator` | `packages/validator` | Spec rules `DVL-S*` | v0.2 |
| `packages/report` | new | The issue model and the text, JSON, SARIF and Markdown formatters | v0.3 |
| `packages/check-code` | new | Consumer code rules `DVL-C*` | v0.3 |
| `packages/check-impl` | `packages/generators/tests` | Conformance tests run against a configured implementation, `DVL-I*` | v0.3 |
| `packages/check-figma` | `packages/figma-client` | Figma REST reconciliation, `DVL-F*` | v0.3 |
| `packages/governance` | `packages/governance` | Semver from the spec diff, changelog, `DVL-G*` | v0.3 |
| `packages/generators/*` | `packages/generators/*` | Optional scaffold: React, React Native, stories, JSDoc, MDX docs pages | v0.3 |
| `packages/exporters` | new | Code Connect, DESIGN.md, DTCG, shadcn registry | v0.4 and v1.0 |
| `packages/figma-script` | builder code in `packages/figma-plugin` | Emits a Plugin API script for `use_figma` | v0.4 |
| `packages/import` | new | `dvl import` and the conflict ledger | v0.4 |
| `packages/stress` | new | Script stress harness on Playwright | v1.0 |
| `packages/mcp` | `packages/mcp-server` | Tools, resources, prompts; no transport code | v0.3 |
| `packages/cli` | `packages/cli` | The `dvl` binary | v0.3 |
| `apps/mcp-worker` | `apps/docs/worker` (parts) | Remote MCP on Cloudflare Workers | v0.3 |
| `apps/studio` | new | The Studio: request to approved components, one checked step at a time | v0.2 (first version), v0.3 |
| `action/` | `.github/workflows/ds.yml` logic | The GitHub Action | v0.3 |
| `skills/` | prompts in `packages/agents` | `SKILL.md` folders for each agent skill | v0.3 to v1.0 |
| `fixtures/` | new | Consumer app with known violations, recorded Figma files, stress corpus | v0.2 onward |

**Dependency rule.** `core` depends on nothing in the repo. Every other package may depend on `core` and `report`, never on each other, except `cli`, `mcp` and `action`, which compose them. This keeps each check usable alone.

## 5. Repository changes from today

Release v0.2 is mostly deletion and renaming; nothing new is built until the repo is safe to share and CI is green on the new names.

| ID | Requirement | Priority | Acceptance |
| --- | --- | --- | --- |
| FR-REPO-01 | Remove `Design_System_Platform_PRD.md` and `BUILD-PROMPT.md` from the repo and from git history | P0 | `git log --all -- Design_System_Platform_PRD.md` returns nothing on the published remote |
| FR-REPO-02 | Replace the hard-coded organisation package name in `apps/docs/src/components/CodeTabs.tsx` with the configured package name | P0 | `git grep -i` for the old organisation name returns nothing |
| FR-REPO-03 | Rename packages from `@ds-platform/*` to the final npm scope (working name dvl until it is chosen) and the CLI from `ds` to `dvl` | P0 | `pnpm typecheck` and `pnpm test` pass; `npx dvl --version` prints the version |
| FR-REPO-04 | Delete `packages/agents`, the Settings page, simulation mode and every AI Gateway variable | P0 | No dependency on an LLM SDK or gateway anywhere in the dependency tree |
| FR-REPO-05 | Delete the docs Wizard, the D1 request queue and the Figma job queue (`apps/docs` worker routes, `worker/schema.sql`, `requests/`) | P0 | `wrangler.jsonc` has no D1 binding; `requests/` is gone |
| FR-REPO-06 | Upgrade to Node 22, React 19, Vitest current, and an MCP TypeScript SDK that supports protocol version 2026-07-28 | P0 | CI matrix passes on ubuntu-latest and windows-latest |
| FR-REPO-07 | Replace `.ds-config.yaml` with `dvl.config.json` (section 6) | P0 | `dvl validate` reads only the new file |
| FR-REPO-08 | Add a `LICENSE` (default Apache-2.0, see open questions) and a `CONTRIBUTING.md` | P0 | Files present; package.json `license` fields match |
| FR-REPO-09 | Move the two example components to `examples/` so the repo root is the tool, not a design system | P1 | `dvl init` in an empty folder produces a working project from `examples/` |
| FR-REPO-10 | Add `fixtures/consumer-app` with at least one violation per `DVL-C*` rule | P0 | Fixture snapshot test lists exactly the planted violations |
| FR-REPO-11 | Keep the product name, CLI command, config file name, rule prefix and MCP URI scheme in one constants module in core, since dvl is a working name | P0 | A test fails if the working name appears in source outside that module and package manifests |

The history rewrite in FR-REPO-01 needs `git filter-repo` and a force push. Do it before anyone else clones or forks the repo, and before the repo link appears anywhere public.

## 6. The contract

Schema v2 keeps every v1 field and adds guidance, deprecation, Figma and code mappings, and content constraints. Facts are never stored in the spec; `describeFacts` compiles them on demand.

### 6.1 Spec schema v2: what changes

| Field | Level | Type | Rule |
| --- | --- | --- | --- |
| `schemaVersion` | component | `2` | Required |
| `guidance` | component | `{ use: string, avoid?: string }` | Required when `status` is `stable` |
| `figma` | component | `{ componentSet?: string, url?: string }` | Optional. `url` is the component set's node link, used by `check figma` and Code Connect |
| `code` | component | `{ react?: { package?, export? }, reactNative?: { package?, export? } }` | Optional. Overrides the config defaults for this component |
| `contentConstraints` | component | `[{ part, maxLines?, truncation?: "end" \| "none", allowWrap?: boolean, minHeight?: TokenRef }]` | Optional. Read by `check impl` and the stress test |
| `description` | prop | string | Unchanged, now defined as a one-sentence summary |
| `valueGuidance` | prop (enum only) | `{ [value]: { use: string, avoid?: string } }` | Every value needs an entry when `status` is `stable` |
| `guidance` | prop (non-enum) | `{ use?: string, avoid?: string }` | Optional |
| `related` | prop | `string[]` | Must name declared props |
| `deprecated` | prop | `{ since: semver, replacement?: string, note?: string }` | Optional |
| `deprecatedValues` | prop (enum only) | `{ [value]: { since, replacement? } }` | Optional |

A prop in v2, using today's Button:

```json
{
  "name": "variant",
  "type": "enum",
  "values": ["primary", "secondary", "tertiary"],
  "default": "primary",
  "required": false,
  "platforms": ["react", "react-native"],
  "description": "Sets how much attention the button asks for.",
  "valueGuidance": {
    "primary":   { "use": "The one action that moves the task forward.", "avoid": "Two primaries in one view." },
    "secondary": { "use": "A real alternative to the primary.", "avoid": "Destructive actions." },
    "tertiary":  { "use": "Low-emphasis actions inside content.", "avoid": "Final or destructive actions." }
  },
  "related": ["size", "disabled"]
}
```

### 6.2 Config: `dvl.config.json`

```json
{
  "$schema": "./node_modules/dvl/config.schema.json",
  "components": "components",
  "tokens": "tokens/tokens.json",
  "packages": { "react": "@acme/ds-react", "reactNative": "@acme/ds-native" },
  "generate": { "outDir": "generated", "react": true, "reactNative": true, "stories": true, "docs": true },
  "check": {
    "code": { "include": ["apps/**/*.{ts,tsx}"], "exclude": ["**/*.test.tsx"] },
    "impl": { "react": "packages/ds-react/src/index.ts", "reactNative": "packages/ds-native/src/index.ts" },
    "figma": { "fileKey": "AbCdEf123" }
  },
  "exports": { "codeConnect": true, "designMd": true, "dtcg": true, "shadcn": false },
  "rules": { "DVL-C007": "warn" }
}
```

### 6.3 Compiled facts and the contract bundle

`describeFacts(spec, tokens)` returns, per prop and value: the default, every token binding by part and state with its resolved value, the combinations it is illegal with, contrast pairs with computed ratios, and a `gaps` list (rules `DVL-S006` and `DVL-S008`). Keys are sorted so the output is byte-stable.

`dvl build` also writes `generated/contract.json`: every spec, its facts, the resolved tokens, the git commit it came from, and a SHA-256 of the canonical JSON. The remote MCP server and conformance receipts both read this bundle.

| ID | Requirement | Priority | Acceptance |
| --- | --- | --- | --- |
| FR-CON-01 | Zod schema v2 in `core`, with JSON Schema emitted to `schemas/component.schema.json` | P0 | Both example specs validate after migration |
| FR-CON-02 | `dvl migrate-spec` converts v1 specs to v2 without losing data | P0 | Round-trip test: every v1 field is present and equal after migration |
| FR-CON-03 | `describeFacts` as a pure function | P0 | Snapshot test for Button reports the three known gaps: no disabled tokens on `secondary` and `tertiary`, no focus token, no contrast pair for `tertiary` |
| FR-CON-04 | Config schema with defaults, published as JSON Schema | P0 | A config with only `components` and `tokens` is valid |
| FR-CON-05 | Contract bundle with a stable hash | P0 | Building twice from the same commit gives the same hash on Linux and Windows |

## 7. Rule catalog

Every finding in dvl comes from a numbered rule, and every rule points back to the line of the contract it enforces. Severities are defaults; `rules` in the config can set any rule to `error`, `warn` or `off`.

### 7.1 The issue model

```json
{
  "rule": "DVL-C004",
  "severity": "error",
  "surface": "code",
  "component": "button",
  "file": "apps/web/src/Checkout.tsx",
  "line": 42,
  "column": 7,
  "message": "variant=\"tertiary\" with size=\"large\" is not allowed",
  "fix": { "description": "Use size=\"medium\" or variant=\"secondary\"", "edits": [] },
  "contractRef": "components/button/spec.json#/invalidCombinations/0"
}
```

`contractRef` is required on every issue. `fix.edits` holds text edits when the fix is mechanical, so agents and editors can apply it directly.

### 7.2 Rules

| ID | Surface | Default | Checks | Release |
| --- | --- | --- | --- | --- |
| DVL-S001 | spec | error | Spec matches schema v2 | v0.2 (exists) |
| DVL-S002 | spec | error | No raw colour, size or spacing values in a spec | v0.2 (exists) |
| DVL-S003 | spec | error | Every token reference resolves | v0.2 (exists) |
| DVL-S004 | spec | error | Examples use declared props and legal combinations | v0.2 (exists) |
| DVL-S005 | spec | error | Declared contrast pairs meet their ratio | v0.2 (exists) |
| DVL-S006 | spec | warn | Each declared state other than `default` has a token binding for every enum value it applies to | v0.3 |
| DVL-S007 | spec | warn (error when `stable`) | Every enum value has `valueGuidance`; component has `guidance` | v0.3 |
| DVL-S008 | spec | warn | Every foreground colour binding is covered by a contrast pair | v0.3 |
| DVL-S009 | spec | error | `related`, `deprecated.replacement` and constraint parts name things that exist | v0.3 |
| DVL-S010 | spec | warn | Guidance text does not name props or values the spec lacks (checks backticked identifiers) | v0.3 |
| DVL-C001 | code | error | Imported component exists in the contract | v0.3 |
| DVL-C002 | code | error | Every prop passed is declared for that platform | v0.3 |
| DVL-C003 | code | error | A literal enum value is one of the declared values | v0.3 |
| DVL-C004 | code | error | Literal props do not form an illegal combination | v0.3 |
| DVL-C005 | code | error | Required props are present (skipped when props are spread) | v0.3 |
| DVL-C006 | code | warn | No deprecated prop or value | v0.3 |
| DVL-C007 | code | warn | No raw colour or pixel values in `style` or `className` on a system component | v0.3 |
| DVL-I001 | impl | error | Rendered role matches `accessibility.role` | v0.3 |
| DVL-I002 | impl | error | Each documented keyboard interaction works | v0.3 |
| DVL-I003 | impl | error | Each ARIA condition holds | v0.3 |
| DVL-I004 | impl | error | Every legal combination renders on web and through react-native-web | v0.3 |
| DVL-I005 | impl | error | Disabled and loading block activation | v0.3 |
| DVL-I006 | impl | warn | Implementation's exported prop type has every spec prop, with matching enum values | v0.4 |
| DVL-F001 | figma | error | A component set exists for the component | v0.3 |
| DVL-F002 | figma | error | Variant properties match enum props plus `state` | v0.3 |
| DVL-F003 | figma | error | Every legal combination exists as a variant | v0.3 |
| DVL-F004 | figma | error | No illegal combination exists as a variant | v0.3 |
| DVL-F005 | figma | error | Styled properties are bound to variables, not raw values | v0.3 |
| DVL-F006 | figma | warn | Component set and variant descriptions match the guidance | v0.4 |
| DVL-G001 | governance | error | Declared version matches the bump the diff implies | v0.3 (exists) |
| DVL-G002 | governance | error | A changelog entry exists for the new version | v0.3 (exists) |
| DVL-Q001 | stress | warn | Text parts do not clip or overflow without a declared truncation | v1.0 |
| DVL-Q002 | stress | warn | Font sizes scale with the user's text size | v1.0 |
| DVL-Q003 | stress | warn | Root meets the minimum target size (default 24 by 24 CSS px, or the spec's requirement) | v1.0 |

### 7.3 Suppressions

In code: `// dvl-ignore-next-line DVL-C003 -- reason`. The reason is required; a suppression without one is itself an error. Suppressions are counted in every report so the false-positive rate can be measured.

## 8. CLI

One binary, `dvl`, with every command scriptable: no prompts unless `init` is run in a terminal, and every command can print JSON.

### 8.1 Commands

| ID | Command | What it does | Key flags | Release |
| --- | --- | --- | --- | --- |
| FR-CLI-01 | `dvl init` | Writes `dvl.config.json`, detects React and React Native packages, optionally adds the GitHub workflow and an example component | `--yes`, `--with-example`, `--with-workflow` | v0.3 |
| FR-CLI-02 | `dvl validate [ids...]` | Runs spec rules `DVL-S*` | `--format` | v0.2 |
| FR-CLI-03 | `dvl build [ids...]` | Validates, then writes generated code, docs, exports and `contract.json` | `--only react,stories,...`, `--clean` | v0.3 |
| FR-CLI-04 | `dvl check [surfaces...]` | Runs `sync`, `code`, `impl` and `figma` checks; with no argument, every surface the config enables | `--format`, `--changed-since <ref>`, `--max-warnings <n>`, `--report usage` | v0.3 |
| FR-CLI-05 | `dvl diff <id\|--all>` | Derives the semver bump from the spec diff, fails on mismatch | `--base <ref>`, `--write` (writes changelog and migration notes) | v0.3 |
| FR-CLI-06 | `dvl describe <id>` | Prints compiled facts, current guidance and gaps | `--json`, `--facts-only` | v0.3 |
| FR-CLI-07 | `dvl mcp` | Runs the MCP server over stdio against the local repo | `--root <dir>` | v0.3 |
| FR-CLI-08 | `dvl migrate-spec` | Converts v1 specs to v2 in place | `--dry-run` | v0.2 |
| FR-CLI-09 | `dvl export <target>` | Writes one export: `code-connect`, `design-md`, `dtcg`, `shadcn` | `--out <dir>` | v0.4 |
| FR-CLI-10 | `dvl figma script <id>` | Prints a Plugin API script that builds or updates the component in Figma | `--descriptions-only`, `--out <file>` | v0.4 |
| FR-CLI-11 | `dvl import` | Drafts specs from code, Storybook and Figma, and writes the conflict ledger | `--from code:<glob>`, `--from storybook:<url>`, `--from figma:<fileKey>` | v0.4 |
| FR-CLI-12 | `dvl import resolve <conflictId>` | Records a decision in the ledger | `--use code\|figma\|storybook`, `--value <json>`, `--by <name>` | v0.4 |
| FR-CLI-13 | `dvl import promote <id>` | Moves a draft with no open conflicts into `components/` | none | v0.4 |
| FR-CLI-14 | `dvl receipt` | Prints a conformance receipt for the current branch | `--format md\|json` | v0.4 |
| FR-CLI-15 | `dvl stress <id\|--all>` | Runs the script stress test and writes an HTML report | `--scripts ml,ta,hi,ar`, `--scale 1,2`, `--out <dir>` | v1.0 |

### 8.2 Output and exit codes

- `--format text` (default in a terminal), `json` (default when not a TTY), `sarif` (for GitHub code scanning), `md` (for PR comments).
- Exit `0`: no errors. Exit `1`: at least one error, or more warnings than `--max-warnings`. Exit `2`: usage or config error. Exit `3`: internal error, with a stack trace only when `DVL_DEBUG=1`.
- Paths in output are always repo-relative with forward slashes, on every OS.
- Text output groups issues by file, then line, and ends with one summary line: `3 errors, 1 warning across 2 surfaces`.

**Acceptance for the whole CLI:** the fixture consumer app produces the same JSON report on Linux and Windows, byte for byte.

## 9. Checks in detail

Five checks, each runnable alone, each reporting through the same issue model. None of them executes user code except `check impl`, which runs the user's own components in a test runner.

### 9.1 `check sync`

The existing sync gate: regenerate into memory and fail if `generated/` differs from what `dvl build` would write now. Unchanged except for new outputs (exports, `contract.json`).

### 9.2 `check code`

Parses consumer files with the TypeScript compiler API (`ts.createSourceFile`, no type checking, so it stays fast) and checks every JSX element imported from a configured system package.

- **Import resolution:** named imports, aliases (`import { Button as B }`) and namespace imports (`import * as DS`). Re-exports through a local barrel file are followed one level.
- **Known values:** string, number and boolean literals, boolean shorthand (`<Button disabled />`), and template strings without expressions. Anything else is unknown.
- **Unknown values are never guessed.** `DVL-C003` skips them; `DVL-C004` runs only when every prop in the combination is known; `DVL-C005` skips elements with spread props.
- **Platform:** files that import from the React Native package are checked against props whose `platforms` include `react-native`.
- **Scope:** `include` and `exclude` globs from the config; `--changed-since <ref>` limits the run to files changed since that git ref.
- **Usage report:** `--report usage` counts every prop value per component across the scanned files and writes `usage.json`. This is the data source for the Usage cartographer later.

Acceptance (FR-CHK-01): the fixture consumer app reports exactly its planted violations, with correct lines and columns, and zero issues on its clean files.

### 9.3 `check impl`

Generates conformance tests from each spec into a temp folder, points their imports at the implementation named in `check.impl`, and runs them with Vitest (jsdom plus Testing Library for web; react-native-web for native, as the repo does today).

- Tests cover rules `DVL-I001` to `DVL-I005`: role, keyboard, ARIA conditions, every legal combination rendering, and disabled or loading blocking activation.
- `DVL-I006` (v0.4) reads the implementation's exported props type with the TypeScript type checker and compares it with the spec.
- Test names carry the rule ID, so a failing test maps straight to an issue.

Acceptance (FR-CHK-02): the generated Button passes; a fixture Button that ignores `disabled` fails `DVL-I005` and nothing else.

### 9.4 `check figma`

Reads the file with `GET /v1/files/:key` and a `FIGMA_ACCESS_TOKEN`, finds each component set by name (case and separator insensitive, as the reconciler does today), and compares variant names with the spec's legal combinations, using the plugin's existing `prop=value, state=value` naming.

- `DVL-F005` uses the `boundVariables` property the file endpoint returns on every plan.
- Matching each binding to the exact token needs variable names, and Figma's variables REST endpoints are limited to full members of Enterprise orgs ([Figma docs](https://developers.figma.com/docs/rest-api/variables-endpoints)). So exact token matching runs in the agent through `use_figma` (section 13), not in CI.
- No network in tests: recorded file JSON lives in `fixtures/figma/`.

Acceptance (FR-CHK-03): a recorded file missing one legal variant and containing `tertiary` with `large` reports exactly `DVL-F003` once and `DVL-F004` once.

### 9.5 `dvl diff`

The existing governance rules stay as they are (removing a prop or value is major, adding one is minor, description changes and changed or removed token bindings are patch, an added binding is minor, newly forbidding a combination is major). v2 adds:

| Change | Bump |
| --- | --- |
| Guidance text added or changed | patch |
| Prop or value marked deprecated | minor |
| Content constraint added that existing usage could violate | major |
| Content constraint relaxed | minor |

Acceptance (FR-CHK-04): a table-driven test covers every row of the existing rules plus the four above.

## 10. GitHub Action and conformance receipts

The Action is the product most teams will meet first, so it must work with three lines of YAML and post one readable comment.

```yaml
- uses: dvl-dev/dvl-action@v1   # final owner/name decided with the npm scope
  with:
    figma-token: ${{ secrets.FIGMA_ACCESS_TOKEN }}
```

### 10.1 Inputs and outputs

| Input | Default | Meaning |
| --- | --- | --- |
| `checks` | `validate,sync,code,impl,figma,diff` | Which checks run; those the config does not enable are skipped |
| `config` | `dvl.config.json` | Config path |
| `changed-only` | `true` on pull requests | Limits `check code` to files changed since the base |
| `fail-on` | `error` | `error` or `warn` |
| `comment` | `true` | Post or update the PR comment |
| `sarif` | `false` | Write `dvl.sarif` for `github/codeql-action/upload-sarif` |
| `require-receipt` | `false` | Fail when a PR changes UI files without a valid receipt |
| `figma-token` | none | Enables `check figma`; without it the check is skipped with a notice |

Outputs: `errors`, `warnings`, `bump` (JSON map of component to bump), `contract-hash`.

### 10.2 Behaviour

- One sticky comment per PR, found by a hidden marker, updated in place on every push.
- The comment has one line per check with its result, then the first 50 issues grouped by file, then a link to the full JSON report uploaded as a workflow artifact.
- Pull requests from forks have no secrets, so `check figma` is skipped with a notice, never failed.
- Permissions needed: `contents: read`, `pull-requests: write`, and `security-events: write` only when SARIF is uploaded.

### 10.3 Conformance receipts

An agent that built UI with the dvl MCP runs `dvl receipt` (or the `make_receipt` MCP tool) and pastes the result into the PR body:

````markdown
<!-- dvl-receipt:v1 -->
```json
{
  "contract": "sha256:4be1...",
  "commit": "a1b2c3d",
  "components": { "button": "1.0.0", "status-indicator": "1.1.0" },
  "checks": { "code": { "errors": 0, "warnings": 0 } },
  "files": ["apps/web/src/Checkout.tsx"]
}
```
````

The Action recomputes the receipt for the PR head. If it matches, the comment says "Receipt verified". If not, it lists what differs. A receipt is never trusted on its own.

| ID | Requirement | Priority | Acceptance |
| --- | --- | --- | --- |
| FR-ACT-01 | Action with the inputs and outputs above | P0 | A workflow in this repo runs the Action against `fixtures/consumer-app` and asserts its outputs |
| FR-ACT-02 | Sticky comment, updated in place | P0 | Two pushes to a test PR leave exactly one dvl comment |
| FR-ACT-03 | SARIF output | P1 | Uploaded SARIF shows inline annotations on the fixture PR |
| FR-ACT-04 | Receipt verification | P1 | A tampered receipt (edited error count) is reported as not verified |

## 11. MCP server

One server definition in `packages/mcp`, two transports: stdio for a local repo, and stateless Streamable HTTP on Cloudflare Workers for a published contract. It speaks protocol version 2026-07-28, which made the protocol stateless so servers can run on serverless and edge infrastructure ([Claude changelog](https://claude.com/changelog/mcp-2026-07-28)).

### 11.1 Tools

| Tool | Input | Output | Release |
| --- | --- | --- | --- |
| `list_components` | `{ category?, status? }` | `[{ id, name, category, status, version, description }]` | v0.3 |
| `get_component` | `{ id, include?: ["facts","guidance","examples","code"] }` | The spec, plus the requested extras | v0.3 |
| `search_components` | `{ query, limit? }` | Ranked matches with the field that matched. Keyword ranking over name, description and guidance; no embeddings in v1 | v0.3 |
| `describe_facts` | `{ id }` | Compiled facts and gaps (section 6.3) | v0.3 |
| `get_tokens` | `{ path? }` | Resolved tokens under a path | v0.3 |
| `check_usage` | `{ code, filename?, platform? }` | Issues from the `DVL-C*` rules. Parses only, never executes | v0.3 |
| `validate_spec` | `{ spec }` | Issues from the `DVL-S*` rules | v0.3 |
| `make_receipt` | `{ files, commit? }` | A receipt (section 10.3). Local transport only | v0.4 |
| `figma_script` | `{ id, descriptionsOnly? }` | A Plugin API script for `use_figma` | v0.4 |
| `show_gallery` | `{ id }` | Opens the variant gallery MCP App | v0.4 |

Every tool returns structured content plus a short text summary. Errors use the issue model from section 7, so an agent can apply `fix.edits` directly.

### 11.2 Resources and prompts

- Resources: `dvl://components/{id}` (the spec), `dvl://tokens` (resolved tokens), `dvl://contract` (bundle metadata and hash).
- Prompts, for clients without skills support: `describe-component`, `import-component`, `stress-component`. Each one carries the same instructions as its skill in section 12.

### 11.3 Variant gallery (MCP App)

An HTML app that renders every legal combination of a component, with its state, compiled in the browser with Sucrase as the docs app does today. It shows a component's facts and guidance beside each variant. Hosts that do not support MCP Apps get a text table instead.

### 11.4 Remote deployment

- `apps/mcp-worker` serves the `contract.json` uploaded by the Action on each merge to the default branch. It never reads a repo directly.
- Auth in v1: none for public contracts, a bearer token for private ones. OAuth is post-v1.
- Limits: answers under 50 KB; `get_component` under 10 KB for a typical component; p95 latency under 300 ms for bundles under 2 MB.

| ID | Requirement | Priority | Acceptance |
| --- | --- | --- | --- |
| FR-MCP-01 | Tools for v0.3 over stdio | P0 | In-memory transport tests call every tool with fixture inputs and snapshot the results |
| FR-MCP-02 | Worker transport, stateless | P0 | Two requests sent to separate Worker instances return identical results |
| FR-MCP-03 | `check_usage` parity with `dvl check code` | P0 | Same fixture file gives the same issues through both |
| FR-MCP-04 | Gallery MCP App | P1 | Renders Button's legal combinations and omits `tertiary` with `large` |
| FR-MCP-05 | Prompts mirroring skills | P1 | Each prompt's text is generated from its `SKILL.md`, never maintained twice |

## 12. Agent skills

Skills are folders under `skills/`, each with a `SKILL.md` that any skills-capable agent can load. They only orchestrate: every fact comes from a dvl tool, and every write is checked by `dvl validate` before the skill finishes.

### 12.1 Prop scribe (`skills/prop-scribe`, v0.3)

Writes full guidance for every prop, value and anatomy part, then publishes it to every surface.

1. Run `dvl describe <id> --json` to get facts, current guidance and gaps.
2. Read optional evidence: GitHub issues labelled `component:<id>`, and `usage.json` from `check code --report usage` if present.
3. Draft `guidance` for the component, `valueGuidance` for every enum value, `guidance` for booleans and other props, and a description for every anatomy part. Guidance says when to use, when not to, and gives one example. It never restates a token, colour or size; those come from facts.
4. Write the fields into `spec.json` and run `dvl validate <id>`. Fix and repeat until `DVL-S007`, `DVL-S009` and `DVL-S010` pass.
5. Run `dvl build <id>` to regenerate JSDoc, docs and exports.
6. If the Figma MCP is connected, run `dvl figma script <id> --descriptions-only` and pass the script to `use_figma`.
7. Open a PR whose body lists the gaps from step 1 as a checklist for the owner.

What each surface receives:

```ts
/**
 * Sets how much attention the button asks for.
 *
 * - `primary`: The one action that moves the task forward. Avoid: two primaries in one view.
 * - `secondary`: A real alternative to the primary. Avoid: destructive actions.
 * - `tertiary`: Low-emphasis actions inside content. Avoid: final or destructive actions.
 *
 * @default "primary"
 */
variant?: "primary" | "secondary" | "tertiary";
```

Figma gets the component `description` plus `guidance.use` on the component set, and on each variant one line built from its values, for example `primary, medium, hover: The one action that moves the task forward.`

Acceptance (FR-SKL-01): on Button, the skill produces guidance for all three variants and three sizes, `dvl validate` passes, and the PR body lists the three known gaps.

### 12.2 Conflict ledger (`skills/conflict-ledger` with `dvl import`, v0.4)

1. Run `dvl import --from code:<glob> --from storybook:<url> --from figma:<fileKey>`.
2. dvl matches components across sources by normalised name, drafts `import/<id>/spec.draft.json`, and writes `import/<id>/ledger.json` and a readable `LEDGER.md`.
3. The skill asks the design system lead about one open conflict at a time, showing each source's value, and records the answer with `dvl import resolve`.
4. When a component has no open conflicts and its draft validates, the skill runs `dvl import promote <id>`. The spec lands with `status: draft`.

Each conflict in `ledger.json`:

```json
{
  "id": "button/props/size/values",
  "field": "/props/2/values",
  "sources": { "code": ["sm", "md", "lg"], "figma": ["small", "medium", "large"], "storybook": ["sm", "md", "lg"] },
  "status": "open",
  "resolution": null,
  "decidedBy": null,
  "decidedAt": null
}
```

Conflict kinds: a prop missing in a source, enum values that differ, defaults that differ, variants present in Figma but not legal in code, token bindings that differ, and raw values.

Acceptance (FR-SKL-02): a fixture with a React Button, a Storybook manifest and a recorded Figma file produces exactly the planted conflicts, and promotes after they are resolved.

### 12.3 Script stress test (`skills/script-stress` with `dvl stress`, v1.0, web only)

1. `dvl stress <id>` builds a harness page for each example and opens it in Playwright's Chromium.
2. It renders each text part with a corpus of long English plus Malayalam, Tamil, Devanagari and right-to-left Arabic strings from `fixtures/stress/strings.json`, at 100% and 200% root font size.
3. It measures with layout boxes: horizontal overflow (`scrollWidth > clientWidth`) without a declared truncation, vertical clipping of the text's own bounding box against its part, font sizes that do not change at 200% (`DVL-Q002`), and root size against the target minimum.
4. It writes `stress-report/index.html` with a screenshot of every failure, and `stress-report/findings.json` using the issue model.
5. The skill turns repeated failures into proposed `contentConstraints` (for example a minimum height instead of a fixed height) and opens a spec PR.

The corpus strings must be reviewed by a native reader of each script before v1.0; machine translation is not enough for this test to be credible.

Acceptance (FR-SKL-03): a fixture button with a fixed height and `overflow: hidden` reports `DVL-Q001` for Malayalam at 200% and passes once the constraint becomes a minimum height.

### 12.4 Builder with receipt (`skills/build-with-dvl`, v0.4)

Tells a coding agent to call `search_components` and `get_component` before writing UI, to run `check_usage` after every edit until it returns no errors, and to finish with `make_receipt`. Acceptance (FR-SKL-04): on a fixture task, the agent's PR carries a receipt the Action verifies.

### 12.5 Studio (`apps/studio`)

A web page where a person drives the whole loop: request, breakdown, match, verify or propose, hand-off. At each step a model proposes, dvl checks the proposal and returns findings with rule IDs, and the person approves, edits or rejects with a note. Rejected and failing proposals go back to the model with the findings, up to three attempts. The Studio reads the design system from any GitHub repository the person names (`dvl-demo` by default) and opens its pull request there, where the design system's own CI runs dvl again. People bring their own keys: an API key from Anthropic, OpenAI, Google Gemini, OpenRouter or any OpenAI-compatible endpoint pays for the model, and an optional GitHub token reads private repositories and opens the pull request. The keys stay in the browser tab and pass through the Studio's server on each request without being stored, so the server holds no secrets.

The first version (before v0.3) checks a proposed element tree with the code rules `DVL-C001` to `C006` and prints JSX from the approved tree. In v0.3 it moves to `search_components` and `check code`, sharing them with the MCP server.

| ID | Requirement | Priority | Acceptance |
| --- | --- | --- | --- |
| FR-STU-01 | The Studio is a separate client; dvl's packages never depend on a model SDK | P0 | A test fails if any `packages/**/package.json` lists a model SDK |
| FR-STU-02 | Deterministic search, JSX printer and build sheet | P0 | Same query gives the same ranking; the build sheet is byte-stable for the same session |
| FR-STU-03 | Code rules apply to element trees | P0 | One test per rule C001 to C006 on a fixture tree, with JSON pointers into the tree |
| FR-STU-04 | Each step retries with the checker's findings | P0 | A scripted model that errs once is retried with the finding in its prompt and stops when clean; it gives up after three attempts |
| FR-STU-05 | Bring your own key from any supported provider, any repository, rate limit; the pull request is re-checked on the server | P0 | 401 with no model or GitHub call when a model step has no Anthropic key; 400 with no GitHub call for a malformed repository or branch; a private repository read with a token is never served from cache without it; 400 and no GitHub write when opening a pull request without a token; 422 and no GitHub write when any spec or tree has an error |
| FR-STU-06 | Approve is disabled while any error remains; hand edits are checked as you type | P0 | Component test of the gate |
| FR-STU-07 | Offline replay of a recorded session | P1 | Replay answers every call from the recording without touching the network |

## 13. Exports and the Figma builder

Exports put the contract into formats other tools already read; the Figma builder replaces the plugin and job queue with a script an agent runs through `use_figma`.

### 13.1 Exports

| ID | Export | Output | Priority | Acceptance |
| --- | --- | --- | --- | --- |
| FR-EXP-01 | JSDoc in generated components | Prop docs as in section 12.1 | P0 (v0.3) | A Storybook 10 fixture with the manifest enabled lists Button's props with the spec's descriptions in `manifest/components.json` |
| FR-EXP-02 | Code Connect | One template file per component, mapping enum props to the variant property of the same name and booleans to boolean properties. Needs `figma.url` on the spec | P1 (v0.4) | Snapshot of the template; a manual check in Dev Mode shows the right snippet for three variants |
| FR-EXP-03 | DESIGN.md | Tokens in YAML front matter, then one prose section per component built from description and guidance | P1 (v0.4) | `npx @google/design.md lint` reports zero errors |
| FR-EXP-04 | DTCG tokens | `generated/tokens.dtcg.json`, aliases preserved, for Figma's native variable import | P1 (v0.4) | Schema test against the DTCG 2025.10 format; one manual import into Figma recorded in the docs |
| FR-EXP-05 | shadcn registry | `generated/registry/registry.json` and one item per component, with CSS variables from tokens | P2 (v1.0) | `npx shadcn add` installs Button into a fixture app, and `dvl check impl` passes against the installed copy |

Figma stopped updating Code Connect's framework parsers after 17 August 2026 and recommends template files, so FR-EXP-02 targets templates only ([Code Connect docs](https://docsearch.algolia.com/mcp/docs/repo/figma/code-connect)).

### 13.2 Figma builder through `use_figma`

`packages/figma-script` bundles today's builder code (`builder.ts`, `variables.ts`, `combos.ts`) with esbuild into one self-contained script, with the spec and resolved tokens inlined as JSON. `dvl figma script <id>` prints it; the agent passes it to `use_figma`, which runs code through Figma's Plugin API and needs a Professional plan or above and edit access ([Figma docs](https://developers.figma.com/docs/figma-mcp-server/write-to-canvas)).

- **Idempotent:** the script owns a page named `dvl / <Name>` and rebuilds its contents on every run. It finds the variable collection `dvl tokens` by name and updates variables by name, never duplicating them.
- **Returns a summary:** `{ componentSetId, variants, variablesCreated, variablesUpdated }`, printed so the agent can report it.
- **Descriptions only:** `--descriptions-only` sets descriptions on an existing component set and its variants, matched by variant name, without rebuilding anything.
- **Verify mode:** `--verify` emits a read-only script that returns, for each variant, the names of the variables bound to each part. `dvl check figma --from-agent <file>` then does exact token matching, which closes the gap left by the Enterprise-only variables REST endpoints.
- **Size:** if a script proves too large for one call, split it into a tokens step and a components step. Measure the limit during v0.4 and record it in the docs.
- **Fallback:** keep `packages/figma-plugin` for teams whose agent cannot write to the canvas, rebuilt to accept a pasted `contract.json` with no network calls. P2.

| ID | Requirement | Priority | Acceptance |
| --- | --- | --- | --- |
| FR-FIG-01 | Build script | P0 (v0.4) | Running the Button script twice on an empty file leaves one component set with every legal variant and one variable collection |
| FR-FIG-02 | Descriptions-only script | P0 (v0.4) | After a run, every variant carries a description and `DVL-F006` passes |
| FR-FIG-03 | Verify script and `--from-agent` | P1 (v0.4) | A variant bound to the wrong variable is reported with the expected and actual token names |

## 14. Non-functional requirements and testing

Determinism is the requirement everything else rests on: the same contract and the same code must give the same report on every machine.

| ID | Requirement | Acceptance |
| --- | --- | --- |
| NFR-01 Determinism | Generators, exports, facts and reports are byte-stable: sorted keys, sorted issues, no timestamps in generated files, LF line endings | Build and check on Linux and Windows in CI; outputs compared byte for byte |
| NFR-02 No models inside | No LLM SDK, gateway or API key anywhere in dvl's packages | A CI step fails if the dependency tree contains a known LLM SDK |
| NFR-03 Speed | `validate` plus `build` for 50 components under 10 s; `check code` on 1,000 files under 15 s; MCP p95 under 300 ms | Benchmarks in CI on a GitHub-hosted Linux runner, with a 20% regression budget |
| NFR-04 Security | Figma tokens only from environment or secrets, never logged; `check_usage` and `check code` parse and never execute; remote MCP is read-only; generated Figma scripts contain no user-supplied code | Tests assert tokens never appear in logs or reports; a fuzz test feeds hostile JSX to `check_usage` |
| NFR-05 Privacy | No telemetry in v1 | No network calls except Figma REST when `check figma` runs, and the MCP transport |
| NFR-06 Compatibility | Node 22 LTS or later; Linux, macOS and Windows; npm, pnpm and Yarn consumers; React 19 in generated code | CI matrix on Linux and Windows; consumer fixtures for npm and pnpm |
| NFR-07 Errors people can act on | Every issue names the file, location, rule, contract line and a fix | Snapshot tests on each rule's message |
| NFR-08 Accessibility of dvl's own output | The variant gallery and stress report meet WCAG 2.2 AA | axe runs on both in CI |

### 14.1 Test strategy

- **Unit:** each rule has a good fixture and a bad fixture, and the bad one must produce exactly one issue of that rule.
- **Golden files:** every generator and exporter has checked-in expected output for both example components; a diff fails the test.
- **Fixture consumer app:** `fixtures/consumer-app` holds every `DVL-C*` violation once, plus clean files; its full JSON report is snapshotted.
- **Recorded Figma files:** `fixtures/figma/*.json` stand in for the REST API, so no test touches the network.
- **MCP:** in-memory transport tests for every tool, and a Worker test through the Workers Vitest integration.
- **Action:** a workflow in this repo runs the Action against the fixture app on every PR.
- **Skills:** each skill has a scripted fixture task whose end state (files, validate result, PR body) is asserted; the model's wording is not.

## 15. Milestones

Each release ends at a gate that has to be met before the next one starts; the requirement IDs below are the build checklist.

&#91;embedded content: v1 releases · 4 releases, 4 gates over 12 weeks\]

The week-8 gate is the stop-or-continue point from the product plan; the checklists below are the work inside each release.

**v0.2 Clean, week 1**

- [ ] FR-REPO-01 to FR-REPO-10
- [ ] FR-CON-01, FR-CON-02, FR-CON-04
- [ ] FR-CLI-02, FR-CLI-08

**v0.3 Referee, weeks 2 to 4**

- [ ] FR-CON-03, FR-CON-05
- [ ] FR-CLI-01, FR-CLI-03 to FR-CLI-07
- [ ] Rules DVL-S006 to S010, C001 to C007, I001 to I005, F001 to F005, G001 and G002
- [ ] FR-CHK-01 to FR-CHK-04
- [ ] FR-ACT-01, FR-ACT-02
- [ ] FR-MCP-01 to FR-MCP-03
- [ ] FR-EXP-01, FR-SKL-01

**v0.4 Interop, weeks 5 to 8**

- [ ] FR-CLI-09 to FR-CLI-14
- [ ] Rules DVL-I006, F006
- [ ] FR-ACT-03, FR-ACT-04
- [ ] FR-MCP-04, FR-MCP-05
- [ ] FR-EXP-02 to FR-EXP-04
- [ ] FR-FIG-01 to FR-FIG-03
- [ ] FR-SKL-02, FR-SKL-04

**v1.0 Proof, weeks 9 to 12**

- [ ] FR-CLI-15, FR-SKL-03, rules DVL-Q001 to Q003
- [ ] FR-EXP-05
- [ ] Documentation site with install guide, rule reference generated from the catalog, and one page per skill
- [ ] Tag v1.0 and publish packages, the Action and the Worker

## 16. Out of scope and open questions

Everything event-driven waits for the hosted runner after v1; every open question below has a default, so building can start before it is answered.

**Out of scope for v1**

- Figma inbox (`LIBRARY_PUBLISH` webhook to spec PR), Ready-for-dev reviewer, Migration shepherd: all need an always-on runner.
- Usage cartographer beyond the `--report usage` data file.
- Visual diff explainer, React and React Native parity auditor beyond today's native smoke tests, accessibility prover beyond `DVL-I001` to `DVL-I005`.
- Script stress test on real devices or the React Native renderer; v1 is web only.
- OAuth for the remote MCP, teams and roles, any dashboard.
- Angular, Vue, Web Components, SwiftUI or Compose output.

**Open questions, with the default used until decided**

| Question | Default | Decide by |
| --- | --- | --- |
| Product name and npm scope | `dvl` is a working name only. Product name, CLI command, npm scope and Action name are chosen together | End of week 1 |
| Licence | Apache-2.0 | End of week 1 |
| Owner and name of the GitHub Action | Same owner as the npm scope | End of week 1 |
| Does `check code` follow barrel re-exports more than one level deep? | No; one level | v0.3 review |
| Where does the remote MCP keep `contract.json`? | Workers KV, written by the Action on merges to the default branch | v0.3 |
| Is `contentConstraints.minHeight` a token reference or a number? | Token reference, like every other size | v1.0 planning |
| Who reviews the stress corpus? | One native reader per script, credited in the repo | Before v1.0 |
