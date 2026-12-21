import type { ComponentSpec } from "@dvl/core/schema";
import type { TokenTree } from "@dvl/core/tokens";
import type { UsageNode, ValidationIssue } from "@dvl/validator";

export type { UsageNode, ValidationIssue };

/** The design system the Studio works against: every spec plus the tokens, at one git ref. */
export interface Contract {
  specs: ComponentSpec[];
  tokens: TokenTree;
  ref: string;
}

/** One piece of UI the request needs, from the breakdown step. */
export interface Need {
  id: string;
  title: string;
  description: string;
  content: string[];
  behaviours: string[];
}

/** For one need: reuse a single component, compose several, or a gap (nothing fits). */
export interface MatchOutcome {
  needId: string;
  kind: "reuse" | "compose" | "gap";
  components: string[];
  rationale: string;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

/** One model proposal and what the referee found in it. */
export interface Attempt<T> {
  proposal: T;
  findings: ValidationIssue[];
}

export type StepResult<T> =
  | { proposal: T; findings: ValidationIssue[]; attempts: Attempt<T>[]; usage: Usage }
  | { error: string };

export type StepName = "request" | "breakdown" | "match" | "verify" | "propose" | "design" | "handoff";

/** Every decision, in order. It ends up in the build sheet and the PR body. */
export interface Decision {
  step: StepName;
  needId?: string;
  /** "agent" means the agent did this step alone and a deterministic check passed it. */
  action: "approve" | "edit" | "reject" | "agent";
  note?: string;
  summary: string;
}

/** A Figma variable matched to a design system token path. */
export interface DesignTokenMatch {
  token: string;
  figmaName: string;
}

/** What the Studio found in Figma for one new component. */
export interface DesignCheck {
  ok: boolean;
  /** Variant axes from the spec that a Figma variant name mentions. */
  matched: string[];
  /** Variant axes from the spec that no Figma variant name mentions. Reported, not blocking. */
  missing: string[];
  issues: string[];
  /** Figma node ID for the matched component or component set. */
  nodeId?: string;
  /** Thumbnail image URL returned by Figma's /images endpoint, if available. */
  thumbnailUrl?: string;
  /** Variable names found in Figma that match a token in the contract. */
  matchedTokens?: DesignTokenMatch[];
  /** Variable names found in Figma that do not match any contract token. */
  unmatchedTokens?: string[];
}

/** The Figma side of a new component: the comment sent to a designer, and what came back. */
export interface DesignRecord {
  fileKey: string;
  /** Empty until the brief reaches Figma. */
  commentId: string;
  sentAt: string;
  /** The comment text, kept so the person can read what the designer was asked for. */
  brief?: string;
  approvedBy?: string;
  approvedAt?: string;
  approvalNote?: string;
  check?: DesignCheck;
}

export interface Session {
  id: string;
  title: string;
  request: string;
  needs: Need[];
  matches: Record<string, MatchOutcome>;
  trees: Record<string, UsageNode>;
  specs: Record<string, unknown>;
  /** Keyed by need id, for the needs that got a new spec. */
  designs: Record<string, DesignRecord>;
  log: Decision[];
  calls: number;
}

/** The tools the agent can pick from. Each one has a precondition the checker enforces. */
export const AGENT_TOOLS = ["breakdown", "match", "verify", "propose", "ask", "stop"] as const;
export type AgentTool = (typeof AGENT_TOOLS)[number];

/** Why the agent stopped. "review", "design" and "handoff" are the three human gates. */
export type AgentStatus = "review" | "design" | "handoff" | "question" | "blocked" | "stopped";

export interface AgentAnswer {
  question: string;
  answer: string;
}

/** One check result. A pick the checker rejected is recorded as `rejections`. */
export interface AgentTraceEntry {
  tool: AgentTool;
  needId?: string;
  reason: string;
  ok: boolean;
  summary: string;
  /** Messages from picks the checker sent back before this one was accepted. */
  rejections?: string[];
  attempts?: number;
}

/** A proposal an agent run left for a person to review in the usual step screen. */
export interface AgentPending {
  /** Same key the step uses, e.g. "verify:n1" or "propose:n2". */
  key: string;
  result: Exclude<StepResult<unknown>, { error: string }>;
}

/** What POST /api/agent returns. */
export interface AgentResponse {
  status: AgentStatus;
  message: string;
  question?: string;
  session: { needs: Need[]; matches: Record<string, MatchOutcome>; trees: Record<string, UsageNode> };
  decisions: Decision[];
  trace: AgentTraceEntry[];
  pending?: AgentPending;
  usage: Usage;
  calls: number;
}

/** SSE event emitted by POST /api/agent when streaming is requested. */
export type AgentStreamEvent =
  | { type: "trace"; entry: AgentTraceEntry }
  | { type: "done"; response: AgentResponse }
  | { type: "error"; error: string };

export function isError<T>(r: StepResult<T>): r is { error: string } {
  return "error" in r;
}
