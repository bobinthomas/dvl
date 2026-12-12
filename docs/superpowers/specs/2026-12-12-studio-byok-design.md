# Studio: bring your own key, any design system

Revision to `2026-12-12-studio-design.md`. Approved in conversation on 2026-12-12.

## Intent

The Studio should not be limited to one person or one design system. Anyone can open it, point it at their own design system repo, and pay for the model with their own Anthropic API key (BYOK). The owner holds no secrets and carries no model cost.

## Approaches

- **Keys pass through the Worker (chosen).** The browser sends the keys on each request; the Worker uses them for that call only. Small change: the model loop, checker and tests stay. Cost: people must trust that the Worker keeps nothing.
- **Browser calls Anthropic and GitHub directly.** The Worker never sees a key, but the model loop moves into the browser. Rejected for now: a large rewrite two days before the interview.

## Design

- **Setup screen** replaces the passcode screen: model provider, model and API key (required for model steps), design system repo `owner/name` and branch (defaults come from the Worker's `CONTRACT_REPO` / `CONTRACT_BRANCH` vars), GitHub token (optional). A Settings button reopens it. Changing the repo or branch starts a new session.
- **Storage:** the settings live in `sessionStorage` (cleared when the tab closes) and are sent as headers: the model headers below, `x-github-token`, `x-contract-repo`, `x-contract-branch`. The Worker never stores or logs them.
- **Worker:** no secrets. The passcode and the 40-call cap are removed. The per-IP rate limit stays (raised to 30/min, since a session's cost is the visitor's). Model steps without a key return 401; `/api/pr` without a GitHub token returns 400 with a plain message. Repo and branch are validated before they reach a GitHub URL (400 otherwise).
- **Contract loading:** with a token, the GitHub API as today. Without one, the branch is read as one tarball from `codeload.github.com`, with the commit id from its pax header: the anonymous API's 60 requests an hour per IP are used up by Cloudflare's shared outbound IPs. A GitHub 403/429 without a token says to add one. A 404 says the repo or branch wasn't found; a missing config file says the repo isn't set up for the checker.
- **Cache** keyed by repo, branch and a SHA-256 of the token, so a private repo read with one token is never served to a request without it. Bounded to 50 entries.
- **Replay** (`?replay=demo`) is unchanged and needs no key.
- **PRD** FR-STU-05 changes to: BYOK, rate limit, server-side re-check of the pull request.

## Any provider (added the same day)

The key can come from Anthropic or any OpenAI-compatible provider: OpenAI, Google Gemini, OpenRouter, or a custom public https endpoint. Anthropic keeps its SDK and structured outputs; the others share one fetch-based client that asks for the JSON schema, falls back to plain JSON mode where a provider rejects schemas, and sends a malformed answer back once with the parse error. Headers: `x-model-provider`, `x-model-key`, `x-model-name`, `x-model-base-url`. The checker is unchanged, so a weaker model is simply sent back more often.

## Left to the builder

Copy on the setup screen, exact error wording, layout.
