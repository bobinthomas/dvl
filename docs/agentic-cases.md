# Agentic cases for dvl

The best agentic cases are the ones where a model writes and the contract checks, so the agent can run without anyone re-reading its work. Below are thirteen cases in four groups, each described with the same properties. Start with the Prop scribe, the Conflict ledger and the Script stress test.

## Map of the cases

&#91;embedded content: 13 agentic cases · effort against how unusual\]

Placement is my judgment, and effort assumes the phase 1 referee already exists. The top-left quadrant is where dvl can be first without a big build.

## The pattern every case follows

The model writes, the compiler checks, a person approves only what a machine cannot judge. Facts such as tokens, defaults, illegal combinations and contrast ratios are always compiled from the spec, never written by a model. That split is what lets these agents run unattended without the usual review burden.

Two ways a case runs:

- **In the user's own agent** (Claude Code, Cursor, Codex): a skill plus dvl's MCP tools. Free, open source, no runner needed.
- **On an event** (a Figma publish, a merge, a schedule): something always-on has to listen and start the agent. That runner is the first honest reason for a paid hosted tier.

Every card below uses the same properties:

| Property | What it says |
| --- | --- |
| Trigger | What starts the agent |
| What it does | The work, step by step |
| Tools | MCP tools, APIs and runners it needs |
| Guardrail | The deterministic check that makes it safe to run alone |
| Human checkpoint | The one decision a person still makes |
| Output | What exists afterwards |
| Why it is unique | What the market does not already do |
| Size | S is about a week, M two to three weeks, L a month or more, assuming the phase 1 referee exists |

## Writing the system

These three agents create and change the contract itself, so every one of them ends in a reviewed pull request.

### 1. Prop scribe: full property descriptions, everywhere

Writes and maintains a full description for every prop, value, state and part, then publishes the same words to every surface where people and agents look.

- **Trigger:** a spec changes, a component is imported, or someone runs `dvl describe button`.
- **What it does:** compiles the facts from the spec (default, tokens per value and state, illegal combinations, contrast), then drafts the guidance a model is good at: when to use each value, when not to, and an example. It also reads the docs Q&A log and issues to see what people keep asking, and answers those questions in the description.
- **Tools:** dvl MCP (`get_component`, `describe_facts`, `validate_spec`), `use_figma` to write Figma descriptions, git for the PR.
- **Guardrail:** facts are compiled, never written by the model. A rubric check rejects a description that skips a value, contradicts a token, or mentions a prop that does not exist.
- **Human checkpoint:** the component owner approves the guidance wording in the PR. Facts need no review.
- **Output:** guidance fields in `spec.json`, JSDoc in the generated components, a description on the Figma component set and on each variant, a Code Connect template, and the docs page.
- **Why it is unique:** other tools generate docs from code or from prose. This one keeps fact and guidance apart, so a description cannot drift from the tokens. Writing descriptions this way also exposes holes in the contract, as the worked example below shows.
- **Size:** S

### 2. Conflict ledger: onboarding a system that already exists

Turns an existing codebase and Figma library into draft specs, and asks a person only where the sources disagree.

- **Trigger:** `dvl import` on a repo plus a Figma library link.
- **What it does:** reads TypeScript props, Storybook stories and Figma component sets; drafts a spec per component; lines the three sources up and lists every disagreement (Figma radius 8, code radius 6). Then it interviews the design system lead about conflicts only, one at a time.
- **Tools:** repo read, the Storybook components manifest, Figma REST and `get_metadata`, dvl `validate_spec`.
- **Guardrail:** a draft spec is written only if it passes the validator. Unresolved conflicts keep the spec at `status: draft`.
- **Human checkpoint:** the lead resolves each conflict, and the ledger records who decided what.
- **Output:** draft specs, a conflict ledger per component, and a coverage score for the whole system.
- **Why it is unique:** the ledger is a deliverable in its own right. It is the audit you sell in the contract sprint, produced by the tool instead of by hand.
- **Size:** M

### 3. Figma inbox: designers propose changes from Figma

Lets designers keep working in Figma while every library change arrives as a reviewed contract change.

- **Trigger:** Figma's `LIBRARY_PUBLISH` webhook, which lists the components, styles and variables a publish created, modified or deleted ([Figma docs](https://developers.figma.com/docs/rest-api/webhooks-events)).
- **What it does:** diffs the published library against the contract and classifies each change: new variant, renamed property, changed token binding, or raw value. It opens a spec PR with the semver bump the change implies, or comments back in Figma when the change breaks a rule.
- **Tools:** Figma webhooks and REST, dvl diff and governance, GitHub.
- **Guardrail:** the same validator and semver gate as any code PR. Nothing reaches the contract without a merge.
- **Human checkpoint:** PR review by the component owner.
- **Output:** a spec PR named after the design change, with before and after screenshots.
- **Why it is unique:** designers never touch JSON, and Figma still does not become the source of truth. Figma Specs and Check designs work inside Figma; this turns a Figma publish into a governed change everywhere else.
- **Size:** L, because it needs an always-on runner

## Worked example: Button `variant`, fully described

Run on today's Button spec, the Prop scribe produces a full description for `variant` and finds three holes in the contract along the way.

**Compiled from the spec (no model involved)**

- Default `primary`. Values: `primary`, `secondary`, `tertiary`.
- `primary`: fill `color.action.primary.default.bg`, label `color.action.primary.default.fg`. Hover and active both use `color.action.primary.hover.bg`. Disabled has its own fill and label tokens.
- `secondary`: fill `color.action.secondary.default.bg` plus a border, `color.action.secondary.default.border`. Hover and active use `color.action.secondary.hover.bg`.
- `tertiary`: label colour only (`color.action.tertiary.default.fg`), with no fill or border token. Cannot be combined with `size: large`.

**Holes it reports**

- `secondary` and `tertiary` have no disabled tokens, so a disabled secondary button looks the same as an enabled one.
- `focus` is a listed state, but no token defines it. The generated CSS falls back to a hard-coded 2px outline in the text colour.
- Contrast is checked for `primary` and `secondary`, not for `tertiary` text on the page background.

**Guidance drafted by the model, approved by the owner**

- `primary`: the one action that moves the task forward on this screen, such as Schedule pickup. One per view.
- `secondary`: a real alternative to the primary, such as Save draft beside Submit.
- `tertiary`: low-emphasis actions inside content, such as View details. Not for final or destructive actions.

**Where the same words land**

| Surface | What it gets | Why it matters |
| --- | --- | --- |
| `spec.json` | Guidance fields; facts stay computed | The single source |
| Generated React and React Native components | JSDoc on the prop | Storybook builds its components manifest from JSDoc, and its MCP serves that to agents ([Storybook docs](https://storybook.js.org/docs/ai/manifests)) |
| Figma component set and each variant | A description on each | Figma shows descriptions in Dev Mode and uses them in search ([Figma help](https://help.figma.com/hc/en-us/articles/7938814091287)) |
| Code Connect | A template file | Figma stopped updating framework parsers after 17 August 2026; templates are the supported path ([Code Connect docs](https://docsearch.algolia.com/mcp/docs/repo/figma/code-connect)) |
| Docs site, DESIGN.md export, Figma Specs | The full text | Humans and other agents read the same words |

**Schema change this needs.** Today a prop has one required `description` string. Add per-value guidance and keep facts out of the file:

```json
{
  "name": "variant",
  "type": "enum",
  "values": ["primary", "secondary", "tertiary"],
  "default": "primary",
  "description": "Sets how much attention the button asks for.",
  "valueGuidance": {
    "primary":   { "use": "The one action that moves the task forward.", "avoid": "Two primaries in one view." },
    "secondary": { "use": "A real alternative to the primary.", "avoid": "Destructive actions." },
    "tertiary":  { "use": "Low-emphasis actions inside content.", "avoid": "Final or destructive actions." }
  },
  "related": ["size", "disabled"]
}
```

The compiled facts come from a `describe_facts` step at build time and are never stored by hand.

## Keeping the system healthy

These four agents watch the system after it ships and turn evidence from product code into proposals.

### 4. Usage cartographer

Maps how every product actually uses the system, so the roadmap follows evidence.

- **Trigger:** a weekly schedule, or on demand before a roadmap review.
- **What it does:** scans every product repo for design system usage. It counts each prop value, finds values nobody uses, overrides that repeat (the same style patch in 30 places), and local components that copy a system one.
- **Tools:** GitHub code search or cloned repos, `dvl check code` in report mode.
- **Guardrail:** counts come from the syntax-tree scan, not the model. The model only groups and names the patterns.
- **Human checkpoint:** the design system team picks which proposals become requests.
- **Output:** an adoption map, deprecation candidates, and "add a variant" proposals with every call site attached as evidence.
- **Why it is unique:** the roadmap gets set by what product code does, not by whoever asks loudest.
- **Size:** M

### 5. Migration shepherd

Carries a breaking change across every product until the old API is gone.

- **Trigger:** a spec PR whose governance gate says the bump is major.
- **What it does:** before merge, reports the blast radius: every call site across repos that will break. After merge, it generates codemods from the spec diff for mechanical changes, lets the agent handle the rest, opens a PR in each product repo, and follows them until the old API has zero uses. Then it proposes removing it.
- **Tools:** dvl diff, a codemod runner, GitHub across repos, and the MCP Tasks extension for the long-running part ([MCP 2026-07-28](https://claude.com/blog/bringing-mcp-2026-07-28-to-claude)).
- **Guardrail:** each migration PR must pass that repo's tests and `dvl check code`.
- **Human checkpoint:** each product team merges its own PR.
- **Output:** migration PRs, a rollout tracker, and the final removal PR.
- **Why it is unique:** the semver diff is structured, so the codemod comes from the contract instead of from someone reading a changelog.
- **Size:** L

### 6. Token what-if

Shows the full cost of a token change before anyone commits to it.

- **Trigger:** a question in chat, such as "what if primary becomes #0A66FF?"
- **What it does:** applies the change to a scratch copy, lists every component, state and part it touches, recomputes contrast for every pair, and shows a before and after gallery. It suggests the nearest value that passes.
- **Tools:** a dvl `simulate_tokens` tool, plus an MCP App to show the gallery inside the chat.
- **Guardrail:** token resolution and contrast maths are deterministic. The model only explains the result.
- **Human checkpoint:** none until someone turns the result into a PR.
- **Output:** an impact table, the failing pairs, a suggested value, and an optional PR.
- **Why it is unique:** brand refreshes usually find broken contrast after shipping.
- **Size:** S

### 7. Visual diff explainer

Separates the visual changes a PR meant to make from the ones it did not.

- **Trigger:** visual regression results on a PR, from Chromatic or Playwright screenshots.
- **What it does:** for each changed snapshot, checks whether the spec diff in the same PR explains it (a token changed, so these components should look different). Explained changes are marked expected; unexplained ones block the merge.
- **Tools:** screenshot diff output, dvl diff, token resolution.
- **Guardrail:** "explained" means the snapshot belongs to a component and state whose resolved tokens changed in this PR. Anything else counts as unexplained.
- **Human checkpoint:** the reviewer looks only at unexplained changes.
- **Output:** a PR comment that splits expected changes from unexpected ones.
- **Why it is unique:** visual testing tools know the pixels changed; only the contract knows whether they were meant to.
- **Size:** M

## Serving product teams

These three agents work for the people who consume the system, which is where most of a small design system team's week goes.

### 8. Request concierge

Answers "do we have a component for this?" with working code before it becomes a ticket.

- **Trigger:** a product team asks for a component in Slack or through a GitHub issue form.
- **What it does:** searches the contract for an existing fit or a composition of existing components, builds it and runs the checks. If nothing fits, it files a request with the intake already filled in and links similar requests from other teams.
- **Tools:** dvl MCP (`search_components`, `check_usage`), and the existing intake interview rewritten as a skill.
- **Guardrail:** a proposed composition must pass `dvl check code` before it is offered.
- **Human checkpoint:** the requester accepts or escalates; the design system team approves genuinely new requests.
- **Output:** a working snippet, or one deduplicated request.
- **Why it is unique:** "not as a new component, but here is a composition that passes" is the answer design system teams spend their week giving by hand.
- **Size:** S

### 9. Builder with a conformance receipt

Lets any coding agent build screens from the system and prove it did.

- **Trigger:** any agent building UI in a product repo with the dvl MCP connected.
- **What it does:** fetches components, writes the screen, calls `check_usage`, and fixes violations until none are left. Then it attaches a receipt to the PR: components and versions used, checks run, and zero violations.
- **Tools:** dvl MCP inside the user's own agent.
- **Guardrail:** CI reruns every check, so the receipt is verified rather than trusted.
- **Human checkpoint:** normal code review, now shorter.
- **Output:** the PR plus its receipt.
- **Why it is unique:** only partly. Storybook's MCP already gives agents a test-and-fix loop; the new part is a receipt that covers the contract version and every surface.
- **Size:** S

### 10. Ready-for-dev reviewer

Reviews designs against the contract the moment a designer hands them off.

- **Trigger:** a frame is marked Ready for Dev in Figma, which fires the `DEV_MODE_STATUS_UPDATE` webhook ([Figma changelog](https://developers.figma.com/docs/rest-api/changelog)).
- **What it does:** walks every instance in that frame and flags illegal combinations (`tertiary` with `large`), detached instances, states the flow needs but the design skips (no loading state on a submit button), and raw values. It posts each finding as a comment pinned to the exact node, with the fix.
- **Tools:** Figma webhooks, REST and comments API, dvl rules.
- **Guardrail:** every comment cites the contract rule it applies. A finding without a rule is not posted.
- **Human checkpoint:** the designer resolves or disputes each comment; disputes become contract change requests.
- **Output:** Figma comments and a summary on the ticket.
- **Why it is unique:** Figma's Check designs matches raw values to variables ([Figma help](https://help.figma.com/hc/en-us/articles/39592284074263-Check-designs-in-Figma)). It cannot know that `tertiary` with `large` is illegal, because that rule lives in the contract.
- **Size:** M

## Proving quality

These three agents produce evidence that a component meets its contract under conditions nobody tests by hand.

### 11. Script stress test

Breaks components with real Indian scripts, long content and large text before users do.

- **Trigger:** a new component, or a change to any size or typography token.
- **What it does:** renders every example with long labels and real Malayalam, Tamil and Devanagari text, plus right-to-left Arabic, at 200% text size on the web and the largest font scale on React Native. It measures clipping, truncation and touch target sizes, then proposes contract rules such as a minimum height instead of a fixed one, or a truncation policy.
- **Tools:** Playwright, the React Native renderer or an emulator, screenshot capture, the spec's examples.
- **Guardrail:** measurements come from layout boxes, not the model's eye. The model writes the finding and the proposed rule.
- **Human checkpoint:** the owner accepts or rejects each proposed constraint.
- **Output:** a failure gallery, a spec PR with the new constraints, and new test cases.
- **Why it is unique:** most design systems are only ever tested in English. Indic scripts carry vowel signs above and below the base letter, so they clip inside fixed-height buttons. For Indian product teams this is a real failure you can show in a two-minute demo.
- **Size:** S on the web, M with React Native

### 12. React and React Native parity

Catches the two runtimes drifting apart from the same contract.

- **Trigger:** any change to a component that ships on both runtimes.
- **What it does:** renders the same spec examples on web and native, then compares resolved tokens, sizes, states and accessibility roles against the spec. It reports drift such as padding off by 2, a focus state missing on native, or a role mismatch.
- **Tools:** the generated tests, both renderers, the spec.
- **Guardrail:** each side is compared with the spec's values, never only with the other side's screenshot.
- **Human checkpoint:** the owner fixes the drift or records a platform exception in the spec.
- **Output:** a parity report and explicit platform exceptions in the spec.
- **Why it is unique:** Storybook's agent features only cover React while in preview ([Storybook docs](https://storybook.js.org/docs/ai/mcp/sharing)). Checking both runtimes against one contract is a gap.
- **Size:** M

### 13. Accessibility contract prover

Turns the accessibility section of each spec into evidence.

- **Trigger:** a new component, or a change to its accessibility section.
- **What it does:** drives the component by keyboard and through the accessibility tree, tries each interaction the spec documents, and writes what it saw into the docs.
- **Tools:** Playwright, axe, React Native accessibility props.
- **Guardrail:** pass or fail comes from the tree and the key events, not the model.
- **Human checkpoint:** a manual screen reader check before a component goes stable.
- **Output:** an evidence log, and every failure added as a test.
- **Why it is unique:** only somewhat. axe and Storybook's accessibility tests already cover much of this, so it is worth doing later.
- **Size:** L

## What this changes in the plan

The three starting cases fit the existing roadmap without adding weeks, and the event-driven cases give the hosted tier a real reason to exist.

- **Week 1:** add per-value guidance fields to the schema, so the Prop scribe has somewhere to write.
- **Phase 1:** ship the Prop scribe as a skill plus a `describe_facts` MCP tool. It needs nothing beyond the referee.
- **Phase 2:** build `dvl import` as the Conflict ledger, and use its ledger as the audit deliverable in the contract sprint.
- **Phase 3:** make the Script stress test the demo and the case study. A Malayalam label clipping inside a button, caught and fixed by the contract, is a picture people remember.
- **Hosted tier:** the Figma inbox, the Ready-for-dev reviewer and the Migration shepherd all need an always-on runner listening to Figma and GitHub. Open-source users run every interactive case in their own agent; teams pay for the runner.
