# DS Studio

> `dvl` remains the CLI command, config file (`dvl.config.json`), npm scope (`@dvl/*`), and rule prefix (`DVL-S001`); the product name lives in `packages/core/src/brand.ts`.

DS Studio checks Figma, React, React Native and docs against one machine-readable component contract. The contract is one JSON spec per component (`components/<id>/spec.json`) plus a DTCG token file. Nothing in the CLI, the MCP server or CI calls a model: every check and every generated file is deterministic.

This repo is at **v0.2 "Clean"** of the plan in [`docs/PRD.md`](docs/PRD.md). The checks against product code, Figma and implementations (`check code`, `check figma`, `check impl`), the GitHub Action and the full MCP server land in v0.3.

## Getting started

You need Node 22 or later and pnpm 9.

```sh
pnpm install
pnpm dvl validate   # run the spec rules on every spec
pnpm dvl build      # generate React, React Native, stories and tests into generated/
pnpm dvl check      # fail if generated/ has drifted from what build would write now
pnpm typecheck
pnpm test
```

## The config

Every command reads `dvl.config.json` at the project root. Only `components` and `tokens` are required:

```json
{
  "$schema": "./schemas/config.schema.json",
  "components": "components",
  "tokens": "tokens/tokens.json",
  "packages": { "react": "@acme/ds-react", "reactNative": "@acme/ds-native" }
}
```

The full schema, with defaults, is `schemas/config.schema.json`, generated from `packages/core/src/config.ts`.

## CLI

| Command | What it does |
| --- | --- |
| `dvl validate [ids...] [--format text\|json]` | Runs spec rules `DVL-S001` to `DVL-S005` |
| `dvl build [id]` | Validates, then writes generated code, stories and tests |
| `dvl check [id]` | Sync gate: fails if generated files differ from what `build` would write |
| `dvl changelog <id> [--base <ref>]` | Derives the semver bump from the spec diff, fails on a mismatch, writes the changelog |
| `dvl migrate-spec [--dry-run]` | Converts v1 specs to schema v2 in place, keeping their formatting |

Exit codes: `0` clean, `1` findings, `2` usage or config error, `3` internal error (stack trace with `DVL_DEBUG=1`).

## Spec rules

| Rule | Checks |
| --- | --- |
| `DVL-S001` | The spec matches schema v2 |
| `DVL-S002` | No raw colour, size or spacing values in a spec |
| `DVL-S003` | Every token reference resolves |
| `DVL-S004` | Examples use declared props and legal combinations |
| `DVL-S005` | Declared contrast pairs meet their ratio |

## Schema v2

v2 keeps every v1 field and adds `schemaVersion`, component `guidance`, `figma` and `code` mappings, `contentConstraints`, and per-prop `valueGuidance`, `guidance`, `related`, `deprecated` and `deprecatedValues`. Facts such as defaults, token bindings and contrast are never written into the spec; they are compiled from it. Run `dvl migrate-spec` to move a v1 spec to v2.

## Repository layout

```
components/<id>/spec.json      The contract: one spec per component
tokens/tokens.json             DTCG design tokens
generated/                     build output; never edit by hand, CI checks it is in sync
schemas/                       JSON Schemas generated from the Zod sources
fixtures/                      Test fixtures: v1 specs, a consumer app with planted violations
docs/                          The PRD and the agentic cases it builds towards

packages/core/                 Schema, config, migration, tokens, selectors, the working-name constants
packages/validator/            Spec rules DVL-S*
packages/generators/*          React, React Native, stories and test generators
packages/governance/           Semver from the spec diff, changelog
packages/figma-client/         Figma REST client and reconciliation
packages/figma-plugin/         Figma builder library (Plugin API); becomes the use_figma script in v0.4
packages/mcp-server/           Serves specs over MCP; rebuilt as packages/mcp in v0.3
packages/cli/                  The dvl command

apps/docs/                     Static docs site built from components/ and generated/
apps/studio/                   The Studio: a separate client that runs a model and asks dvl to check every proposal
```

## Docs site

`apps/docs` is a static viewer. It reads specs, generated React source and CSS at build time and renders each component's anatomy, props, variants, states, tokens and accessibility contract.

```sh
pnpm --filter @dvl/docs dev      # local
pnpm --filter @dvl/docs run deploy   # static assets on Cloudflare, Worker dvl-docs
```

## DS Studio

[`apps/studio`](apps/studio/README.md) turns a product request into components the design system already has, one checked step at a time: the model proposes, DS Studio checks, and a person approves, edits or rejects. It includes:

- **Agent loop (`/api/agent`)** with a deterministic referee, checker rejections sent back to the model, clarifying questions, and live SSE trace streaming
- **Figma designer stage (`/api/figma`)** that posts new component specs as comments, gates pull requests on designer approval, diffs bound variables against contract tokens, and renders component thumbnails
- **Isolated sandbox previews** (`<iframe sandbox="">`) in **Verify** and **Review new**, styled from resolved DTCG tokens
- **Repo pre-flight check** on Setup, **BYOK multi-provider support** (Anthropic, OpenAI, Google Gemini, OpenRouter, or any public `https://` OpenAI-compatible endpoint, auto-detected from the key), and **Workers observability** (logs & traces)

It works against any design system repo set up for dvl ([`dvl-demo`](https://github.com/bobinthomas/dvl-demo) by default) and is live at https://dvl-studio.bobinthomas.workers.dev. Keys stay in the browser tab and the server stores nothing.

```sh
pnpm --filter @dvl/studio build && pnpm --filter @dvl/studio exec vite preview   # then open /?replay=demo or /?replay=agent
pnpm --filter @dvl/studio run deploy   # no secrets: visitors bring their own keys
```

`/?replay=demo` plays a recorded manual session with no network or key. `/?replay=agent` streams a recorded agent run (checker rejection, clarifying question, and `ExpiryChip` review gate). `/?record=1` records a live session for export. See [`apps/studio/README.md`](apps/studio/README.md) for full details.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). Licensed under Apache-2.0.
