# Contributing

Thanks for helping. This file covers how the repo is laid out, how to run it, and the few rules every change has to follow.

## Setup

You need Node 22 or later and pnpm 9.

```sh
pnpm install
pnpm typecheck
pnpm test
```

The CLI runs from source with `pnpm dvl <command>`; for example `pnpm dvl validate` or `pnpm dvl build`.

## How work is organised

The build plan is `docs/PRD.md`. Every requirement there has an ID such as `FR-CLI-03`.

- Put the requirement ID in the commit message.
- Put it in the name of the test that proves it.
- A requirement is done when its acceptance line passes as an automated test, not when the code exists.

## Rules every change follows

- **No model calls inside the tool.** The CLI, the Action and the MCP server are deterministic. Agent behaviour lives in `skills/` and runs in the user's own agent.
- **Same input, same output.** Generated files, reports and compiled facts are byte-stable: sorted keys, sorted issues, no timestamps, LF line endings, repo-relative paths with forward slashes.
- **Every finding has a rule ID** and points back to the part of the contract it enforces.
- **The working name lives in one place.** The product name, CLI command, config file name, rule prefix and MCP URI scheme come from `packages/core/src/brand.ts`. A test fails if they appear anywhere else in source.
- **Packages stay independent.** `core` depends on nothing in the repo. Other packages may depend on `core` and the report package, not on each other; only the CLI, the MCP server and the Action compose them.
- **Specs are the source.** After changing a spec or a generator, run `pnpm dvl build` and commit the regenerated files; CI fails if they drift.

## Tests

Each rule needs a good fixture and a bad fixture, and the bad one must produce exactly one issue of that rule. Tests never touch the network: Figma responses are recorded into `fixtures/figma/` (from v0.3).

## Licence

By contributing you agree that your contribution is licensed under the Apache License 2.0, as in `LICENSE`.
