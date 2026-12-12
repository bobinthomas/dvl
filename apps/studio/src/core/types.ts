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

export type StepName = "request" | "breakdown" | "match" | "verify" | "propose" | "handoff";

/** Every human decision, in order. It ends up in the build sheet and the PR body. */
export interface Decision {
  step: StepName;
  needId?: string;
  action: "approve" | "edit" | "reject";
  note?: string;
  summary: string;
}

export interface Session {
  id: string;
  title: string;
  request: string;
  needs: Need[];
  matches: Record<string, MatchOutcome>;
  trees: Record<string, UsageNode>;
  specs: Record<string, unknown>;
  log: Decision[];
  calls: number;
}

export function isError<T>(r: StepResult<T>): r is { error: string } {
  return "error" in r;
}
