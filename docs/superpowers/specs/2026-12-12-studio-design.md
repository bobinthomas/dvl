# dvl Studio: design

Dec 12, 2026 · status: draft for approval

## Why

dvl v1 is a deterministic referee: a CLI, a GitHub Action and an MCP server, none of which call a model. That is the right core, but it has no screen. Bobin presents dvl in interviews as their own build and as their answer to "how do you get from a product need to the right component". For that, the full flow has to be visible and controllable by a person in one place:

1. Put in a request.
2. A model analyses it and finds the components it needs.
3. dvl checks every proposal against the current design system.
4. The system proposes what to build: reuse, a composition, or a new component spec.

The human approves, edits or rejects each step before the next one runs.

The Studio is a separate app that does this. It is a client of dvl, like Claude Code is. The model runs in the Studio, the checks run in dvl, and the person decides. That split is the story: **the model proposes, a deterministic referee decides what is valid, and a human approves.**

## Goals

- One public URL that runs the whole flow end to end, usable in a live interview.
- Every step shows the model's proposal next to dvl's findings (with rule IDs), and waits for the person to approve, edit or reject with a note.
- Nothing leaves the Studio unless dvl passes it: every snippet passes the usage check, every new spec passes `dvl validate`.
- The output is something real: spec files plus snippets to download, or a GitHub pull request that dvl's own CI then checks.
- A decision log of every proposal, finding and human decision, shown at the end and included in the PR body.

## Non-goals

- No user accounts, teams, or server-side history. One passcode, state kept in the browser.
- No Figma output from the Studio (the v0.4 Figma builder can consume its specs later).
- No React Native preview.
- No model calls added to dvl's CLI, Action or MCP server. The PRD's rule stays, reworded to name the Studio as a separate client.

## Anti-goals (failure even if it works)

- The model's answer is treated as final anywhere: a proposal reaches the output without passing dvl.
- dvl's packages import anything from the Studio, or need a model key to run.
- A demo stalls on a silent wait: every model call shows progress, and every failure shows what went wrong and a retry.
- A stranger can run up the API bill from the public URL.

## Approaches considered

| Approach | Trade-off | Decision |
| --- | --- | --- |
| **1. Studio app with its own Worker** | Public link, server holds the key, clear model/referee boundary. Costs model calls; needs a passcode | **Chosen** by Bobin |
| 2. Browser only, bring your own key | Free, nothing secret to host; every demo starts by pasting a key | Rejected: friction in interviews |
| 3. Local `dvl studio` driving the user's agent | Purest fit with the PRD; only runs on one laptop | Rejected: no shareable link |

Control model, decided by Bobin: **approve each step** (the model proposes at every stage, the person accepts, edits or rejects before it moves on), not "person drives, model assists".

## The flow

Each step is one Worker request. The browser holds the session and sends what has been approved so far. The Worker calls the model, runs dvl on the result, and returns the proposal with findings. The person then chooses **Approve**, **Edit** (change it by hand, and dvl re-checks immediately), or **Reject with a note** (the step runs again with the note added).

**Step 1. Request.** Free text describing the screen or feature, plus the target platform (web for v1). Optional: paste an existing component spec or product requirement. *My call: text only in v1, no image upload.*

**Step 2. Breakdown.** The model splits the request into UI needs, each with a short description, the content it shows, its behaviours and states. The person edits the list: rename, merge, delete or add needs.

**Step 3. Match.** For each approved need:

- dvl's deterministic search ranks the contract's components by name, description, guidance, prop names and values.
- The model chooses one of three outcomes:
  - **reuse**: one component, with props
  - **compose**: several components together
  - **gap**: nothing fits
- dvl checks every prop and value the model names against the spec: unknown props, illegal values, illegal combinations and deprecated values, using the same rules as `check code`.
- The person can override the outcome for any need.

**Step 4. Verify.** For each reuse or compose need:

- The model writes a JSX snippet, and dvl's usage check runs on it.
- If there are findings, the model gets them, with their rule IDs and fixes, and tries again, up to 3 attempts. Every attempt is shown.
- A snippet the person accepts must have zero errors.
- *P1:* a live preview renders the snippet with the generated React components, the same ones the docs site uses.

**Step 5. Propose.** For each gap need:

- The model drafts a schema v2 spec, and `dvl validate` runs on it.
- Findings go back to the model, up to 3 attempts.
- The facts dvl compiles from the draft are shown next to it, including its gaps (S006, S008).
- The person edits the spec in an editor that validates as they type. A spec can only be approved when it is valid.

**Step 6. Hand-off.** One build sheet, containing:

- the reused components with their snippets
- the new specs
- the decision log

Two actions:

- **Download**: a zip with `components/<id>/spec.json` for each new spec and `BUILD.md`.
- **Open pull request**: branch `studio/<slug>`, adding the new specs, with the build sheet as the PR body. dvl's normal CI then runs on it.

## Architecture

```
browser (React SPA)                    Worker  apps/studio/worker
  session state in localStorage  --->   POST /api/<step>  (passcode header)
  approve / edit / reject                 1. model call  (Claude API, structured output)
                                          2. dvl checks  (@dvl/core, @dvl/validator, same
                                             functions the MCP server and CLI use)
                                          3. return { proposal, findings, usage }
                                        POST /api/pr  -> GitHub API (fine-grained token)
```

**App.** `apps/studio` is a Vite React SPA and a Worker in one Cloudflare deployment, `dvl-studio`. The Worker serves the assets and the `/api` routes. It is stateless and has no database.

**Contract.** The specs and tokens are bundled at build time, the same way `apps/docs` bundles them. *Later:* the `contract.json` the Action publishes.

**dvl in the Worker.** The Studio needs pure, filesystem-free entry points:
- `validateSpec(spec, tokens)`
- `searchComponents(contract, query)`
- `checkUsageSource(contract, filename, source)`
- `describeFacts(spec, tokens)`

The last three are v0.3 deliverables anyway (`search_components`, `check code`, `describe`). The Studio calls the same functions as the MCP server, so the two always agree. Parity is tested: the same fixture gives the same findings through both.

**Model:**
- Claude through `@anthropic-ai/sdk`, model `claude-opus-5-5`.
- One structured-output call per step (`output_config.format` with a Zod-derived schema). This is a code-controlled workflow, not an agent: the Studio decides what runs next, not the model.
- Effort `medium` by default.
- Server-side refusal fallbacks are on.
- The contract summary sits in a cached system prompt.
- Each response's token usage is shown in the UI.

**Secrets** (Worker secrets, never in the repo):
- `ANTHROPIC_API_KEY`
- `STUDIO_PASSCODE`
- `GITHUB_TOKEN`: fine-grained, contents and pull requests write, on one repo

**Abuse and cost:**
- Every `/api` call needs the passcode.
- Workers rate limiting per IP.
- A cap on model calls per session.

**Prompts.** The old `packages/agents` intake interview and gap analysis are in git history at `fe4d9a2^`. *My call:* use them as a starting point, rewritten for the step structure.

## Testing

- **Model-free in CI.** Each step's handler takes a model client interface. Tests use recorded responses kept as fixtures, so CI never calls the API and the results are deterministic.
- **Referee parity.** The Studio's findings for a fixture snippet equal `dvl check code` on the same file.
- **Gate tests:**
  - a snippet with errors cannot be accepted
  - an invalid spec cannot be approved
  - the PR action refuses unless everything has passed
- **One manual end-to-end run** against the real API before each deploy, recorded as a short screen capture for interviews.

## PRD changes

- **§1 overview, and the non-goal:** "nothing in the CLI, Action or MCP server calls a model" stays. Add: "The Studio (`apps/studio`) is a separate client that runs a model and calls dvl's checks; dvl itself never depends on it."
- **§4 package layout:** add `apps/studio`.
- **New section "Studio"**, with requirements `FR-STU-01`.. covering:
  - the six steps
  - the gates
  - passcode and rate limits
  - the PR hand-off
  - parity with the MCP server
- **Release plan.** *My call:* the Studio becomes its own release, **v0.3s Studio, weeks 5 to 6**, right after v0.3 Referee, because it needs v0.3's search and usage check. Interop and Proof each move back two weeks, making 14 weeks in total. If an interview comes sooner, a thinner Studio can ship first: steps 1, 2, 5 and 6, which need only `validate` (already done).

## Left to the builder

- Layout and visual design of the step screens, following the docs site's tokens.
- The exact search scoring, as long as it is deterministic and tested.
- The zip layout beyond `components/<id>/spec.json`.
- Slugs for branches and component ids, derived from the request title and checked for collisions with existing ids.
