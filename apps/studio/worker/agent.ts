import { z } from "zod/v4";
import { ruleId } from "@dvl/core/brand";
import { designApproved } from "../src/core/design.js";
import {
  AGENT_TOOLS,
  isError,
  type AgentAnswer,
  type AgentPending,
  type AgentResponse,
  type AgentStatus,
  type AgentTraceEntry,
  type Contract,
  type Decision,
  type DesignRecord,
  type MatchOutcome,
  type Need,
  type StepResult,
  type Usage,
  type UsageNode,
  type ValidationIssue,
} from "../src/core/types.js";
import { runWithReferee, type ModelClient, type ModelRequest } from "./model.js";
import { feedbackBlock, noteBlock, systemPrompt } from "./prompts.js";
import { breakdown, match, propose, verify } from "./steps.js";

/** How many model picks the checker may send back before the agent gives up on a turn. */
export const MAX_AGENT_PICKS = 3;
/** How many tools one run of the agent may call before it stops. */
export const MAX_AGENT_TURNS = 8;

export const AgentTurnSchema = z.object({
  reason: z.string().describe("one short sentence: why this tool is next"),
  tool: z.enum(AGENT_TOOLS),
  needId: z.string().nullable().describe("for verify or propose: the need id; null for the other tools"),
  question: z.string().nullable().describe("for ask: one short question for the person; null for the other tools"),
});
export type AgentTurn = z.infer<typeof AgentTurnSchema>;

/** The part of the session the agent reads and updates. */
export interface AgentState {
  request: string;
  title?: string;
  needs: Need[];
  matches: Record<string, MatchOutcome>;
  trees: Record<string, UsageNode>;
  specs: Record<string, unknown>;
}

export interface AgentInput {
  session: AgentState & { designs?: Record<string, DesignRecord | undefined> };
  answers?: AgentAnswer[];
  note?: string;
  maxTurns?: number;
  /** Called as each trace entry finishes so streaming transports can emit live progress. */
  onTrace?: (entry: AgentTraceEntry) => void;
}

export type AgentResult = AgentResponse;

const agentFinding = (message: string, fix: string): ValidationIssue => ({
  rule: ruleId("A", 1),
  severity: "error",
  file: "agent",
  pointer: "/tool",
  message,
  fix,
});

const needIds = (needs: Need[]) => needs.map((n) => n.id).join(", ") || "none";

/** Reuse/compose needs whose match exists and whose tree is not built yet. */
function openVerify(state: AgentState): Need[] {
  return state.needs.filter((n) => state.matches[n.id] && state.matches[n.id].kind !== "gap" && !state.trees[n.id]);
}

/** Gap needs that have no new spec yet. */
function openGaps(state: AgentState): Need[] {
  return state.needs.filter((n) => state.matches[n.id]?.kind === "gap" && state.specs[n.id] === undefined);
}

/**
 * The deterministic check on the model's tool pick. A tool is valid only when
 * its precondition holds. Anything else becomes a finding the model must fix.
 */
export function checkAgentTurn(state: AgentState, turn: AgentTurn): ValidationIssue[] {
  const findings: ValidationIssue[] = [];
  const missing = state.needs.filter((n) => !state.matches[n.id]);
  const unmatched = () => findings.push(agentFinding(`${missing.length} need(s) have no match yet (${needIds(missing)})`, "call match first; it matches every need at once"));

  if (!(AGENT_TOOLS as readonly string[]).includes(turn.tool)) {
    return [agentFinding(`"${String(turn.tool)}" is not a tool`, `use one of [${AGENT_TOOLS.join(", ")}]`)];
  }

  switch (turn.tool) {
    case "ask":
      if (!turn.question || !turn.question.trim()) findings.push(agentFinding("ask needs one question for the person", "put one short, specific question in \"question\", or pick another tool"));
      return findings;
    case "stop":
      return findings;
    case "breakdown":
      if (!state.request.trim()) findings.push(agentFinding("there is no request to break down", "ask the person what they want to build, or stop"));
      if (state.needs.length > 0) findings.push(agentFinding("the request already has needs", "call match, verify, propose, ask or stop"));
      return findings;
    case "match":
      if (state.needs.length === 0) findings.push(agentFinding("there are no needs to match yet", "call breakdown first"));
      else if (missing.length === 0) findings.push(agentFinding("every need already has a match", "call verify, propose, ask or stop"));
      return findings;
    case "verify": {
      if (state.needs.length === 0) findings.push(agentFinding("there are no needs to verify yet", "call breakdown and match first"));
      else if (missing.length > 0) unmatched();
      else {
        const open = openVerify(state);
        if (open.length === 0) findings.push(agentFinding("no reuse or compose need is waiting for a tree", "call propose, ask or stop"));
        else if (!turn.needId) findings.push(agentFinding("verify needs a needId", `set needId to one of [${needIds(open)}]`));
        else if (!open.some((n) => n.id === turn.needId)) {
          findings.push(agentFinding(`"${turn.needId}" is not a need waiting for a tree`, `set needId to one of [${needIds(open)}]`));
        }
      }
      return findings;
    }
    case "propose": {
      if (state.needs.length === 0) findings.push(agentFinding("there are no needs to create a component for yet", "call breakdown and match first"));
      else if (missing.length > 0) unmatched();
      else {
        const open = openGaps(state);
        if (open.length === 0) findings.push(agentFinding("no gap need is waiting for a new spec", "every gap need already has a spec; wait for Review new, or call ask or stop"));
        else if (turn.needId !== open[0].id) {
          findings.push(agentFinding(`"${turn.needId ?? "null"}" is not the next gap need without a spec`, `set needId to "${open[0].id}"; gap needs are reviewed in order`));
        }
      }
      return findings;
    }
  }
}

function describeState(state: AgentState): string {
  if (state.needs.length === 0) return "No needs yet.";
  return state.needs
    .map((need) => {
      const match = state.matches[need.id];
      const spec = state.specs[need.id] as { id?: string } | undefined;
      let status: string;
      if (!match) status = "not matched yet";
      else if (match.kind === "gap") status = spec ? `gap; spec drafted (${spec.id ?? "?"})` : "gap; no spec yet";
      else status = `${match.kind} (${match.components.join(", ") || "-"}); tree ${state.trees[need.id] ? "built" : "not built yet"}`;
      return `- ${need.id} "${need.title}": ${status}`;
    })
    .join("\n");
}

function agentUser(state: AgentState, answers: AgentAnswer[], history: string[], note?: string): string {
  const tools = [
    "- breakdown: split the request into the separate pieces of UI it needs. Valid only when there are no needs yet.",
    "- match: match every need to existing components, or mark it a gap. Valid only when some need has no match.",
    "- verify: build the element tree for one reuse or compose need. Valid only when that need has a match, is not a gap, and has no tree yet. Set needId.",
    "- propose: write a new component spec for one gap need. Valid only when that gap need has no spec yet. Set needId to the first gap need without a spec. This stops for the person to review the new spec.",
    "- ask: stop and ask the person ONE short question when the request is too unclear to continue safely. Put the question in question and set needId to null.",
    "- stop: stop. Set needId and question to null.",
  ].join("\n");
  const qa = answers.length
    ? answers.map((a, i) => `Q${i + 1}: ${a.question}\nA${i + 1}: ${a.answer}`).join("\n")
    : "None.";
  const done = history.length ? history.map((h) => `- ${h}`).join("\n") : "None.";
  return [
    `You are the agent that drives the Studio. Pick the ONE next tool to call.`,
    ``,
    `Tools:`,
    tools,
    ``,
    `Rules:`,
    `- Pick a tool whose precondition holds. The checker rejects a wrong pick and sends the reason back to you; fix it.`,
    `- Never approve your own work and never invent answers. Use only the answers the person gave.`,
    `- Ask only when the request is genuinely unclear and you cannot continue without the answer.`,
    ``,
    `Request title: ${state.title ?? ""}`,
    `Request: ${state.request}`,
    ``,
    `State:`,
    describeState(state),
    ``,
    `Answers from the person so far:`,
    qa,
    ``,
    `Tools you already called in this run:`,
    done,
    noteBlock(note),
  ].join("\n");
}

/** Where the person must act next once the agent has done all it can. */
function gate(state: AgentState, designs: Record<string, DesignRecord | undefined>): { status: AgentStatus; message: string } {
  const gaps = state.needs.filter((n) => state.matches[n.id]?.kind === "gap" && state.specs[n.id] !== undefined);
  const waiting = gaps.filter((n) => !designApproved(designs[n.id]));
  const missing = state.needs.filter((n) => !state.matches[n.id]);
  if (state.needs.length === 0) return { status: "stopped", message: "No needs yet." };
  if (missing.length > 0) return { status: "stopped", message: `Still to do: match ${needIds(missing)}.` };
  const open = openVerify(state);
  if (open.length > 0) return { status: "stopped", message: `Still to do: verify ${needIds(open)}.` };
  const drafts = openGaps(state);
  if (drafts.length > 0) return { status: "stopped", message: `Still to do: create a spec for ${needIds(drafts)}.` };
  if (waiting.length > 0) {
    const names = waiting.map((n) => String((state.specs[n.id] as { name?: string } | undefined)?.name ?? n.title));
    return { status: "design", message: `Waiting for Figma: send ${names.join(", ")} to a designer in the Design stage and read the approval.` };
  }
  return { status: "handoff", message: gaps.length > 0 ? "Every design is approved in Figma. Ready for the Storybook hand-off." : "Nothing is left for the agent. Ready for the Storybook hand-off." };
}

/**
 * The agent loop: the model picks one tool per turn, the checker accepts or
 * rejects the pick, and accepted tools run with their own self-repair loop.
 * The agent stops at the three human gates: Review new (a drafted spec), the
 * Figma design, and the Storybook hand-off (the pull request).
 */
export async function runAgent(model: ModelClient, contract: Contract, input: AgentInput): Promise<AgentResult> {
  const s = {
    needs: input.session.needs,
    matches: input.session.matches,
    trees: input.session.trees,
    specs: input.session.specs,
  };
  const designs = input.session.designs ?? {};
  const state = (): AgentState => ({ request: input.session.request, title: input.session.title, ...s });
  const answers = input.answers ?? [];
  const trace: AgentTraceEntry[] = [];
  const emit = (entry: AgentTraceEntry): void => {
    trace.push(entry);
    input.onTrace?.(entry);
  };
  const decisions: Decision[] = [];
  const history: string[] = [];
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let calls = 0;
  /** Adds a step result's model calls and tokens to the run total. */
  const addStep = (r: StepResult<unknown>): void => {
    if ("error" in r) {
      calls += 1;
      return;
    }
    calls += r.attempts.length;
    usage.inputTokens += r.usage.inputTokens;
    usage.outputTokens += r.usage.outputTokens;
  };

  let status: AgentStatus = "stopped";
  let message = "";
  let question: string | undefined;
  let pending: AgentPending | undefined;
  const maxTurns = Math.max(1, Math.min(input.maxTurns ?? MAX_AGENT_TURNS, 12));

  for (let turn = 0; turn < maxTurns; turn++) {
    const pick = await runWithReferee(
      model,
      (feedback): ModelRequest<AgentTurn> => ({
        system: systemPrompt(contract.specs),
        user: agentUser(state(), answers, history, input.note) + feedbackBlock(feedback),
        schema: AgentTurnSchema,
      }),
      (raw) => ({ proposal: raw, findings: checkAgentTurn(state(), raw) }),
      MAX_AGENT_PICKS
    );
    addStep(pick);
    if (isError(pick)) {
      status = "blocked";
      message = `The agent could not pick a step: ${pick.error}`;
      break;
    }
    const choice = pick.proposal;
    const errors = pick.findings.filter((f) => f.severity === "error");
    const rejections = pick.attempts
      .slice(0, -1)
      .flatMap((a) => a.findings.filter((f) => f.severity === "error").map((f) => f.message));
    const entry: AgentTraceEntry = {
      tool: choice.tool,
      ...(choice.needId ? { needId: choice.needId } : {}),
      reason: choice.reason,
      ok: true,
      summary: "",
      ...(rejections.length > 0 ? { rejections } : {}),
      attempts: pick.attempts.length,
    };
    if (errors.length > 0) {
      entry.ok = false;
      entry.summary = `The checker rejected the pick: ${errors[0].message}`;
      emit(entry);
      status = "blocked";
      message = `The agent stopped: it could not choose a valid next step (${errors[0].message}).`;
      break;
    }

    if (choice.tool === "ask") {
      question = choice.question!.trim();
      entry.summary = question;
      emit(entry);
      status = "question";
      message = question;
      break;
    }
    if (choice.tool === "stop") {
      const next = gate(state(), designs);
      entry.summary = `${choice.reason || "Stopped."} ${next.message}`.trim();
      emit(entry);
      status = next.status;
      message = next.message || choice.reason;
      break;
    }

    const need = choice.needId ? s.needs.find((n) => n.id === choice.needId) : undefined;
    if (choice.tool === "breakdown") {
      const r = await breakdown(model, contract, { request: input.session.request, note: input.note });
      addStep(r);
      if (isError(r)) {
        entry.ok = false; entry.summary = r.error; emit(entry);
        status = "blocked"; message = r.error; break;
      }
      if (r.proposal.length === 0 || r.findings.some((f) => f.severity === "error")) {
        entry.ok = false; entry.summary = "The breakdown has errors."; emit(entry);
        status = "blocked"; message = `The agent could not break the request down cleanly: ${r.findings[0]?.message ?? "no needs were found"}.`; break;
      }
      s.needs = r.proposal;
      const summary = `Broke the request into ${r.proposal.length} need${r.proposal.length === 1 ? "" : "s"}: ${r.proposal.map((n) => n.title).join(", ")}`;
      decisions.push({ step: "breakdown", action: "agent", summary });
      history.push(`breakdown → ${r.proposal.length} needs`);
      entry.summary = summary;
      emit(entry);
      continue;
    }

    if (choice.tool === "match") {
      const r = await match(model, contract, { needs: s.needs, note: input.note });
      addStep(r);
      if (isError(r)) {
        entry.ok = false; entry.summary = r.error; emit(entry);
        status = "blocked"; message = r.error; break;
      }
      if (r.findings.some((f) => f.severity === "error")) {
        entry.ok = false;
        entry.summary = `The scan still has ${r.findings.filter((f) => f.severity === "error").length} error(s).`;
        emit(entry);
        status = "blocked";
        message = "The agent's scan still has errors. Fix them in the Scan step.";
        pending = { key: "match", result: r };
        break;
      }
      s.matches = Object.fromEntries(r.proposal.map((m) => [m.needId, m]));
      const gaps = r.proposal.filter((m) => m.kind === "gap").length;
      const summary = r.proposal.map((m) => `${s.needs.find((n) => n.id === m.needId)?.title ?? m.needId}: ${m.kind}${m.components.length ? ` (${m.components.join(", ")})` : ""}`).join("; ") + (gaps > 0 ? `. ${gaps} new component${gaps === 1 ? "" : "s"} needed` : "");
      decisions.push({ step: "match", action: "agent", summary });
      history.push(`match → ${gaps} gap need${gaps === 1 ? "" : "s"}`);
      entry.summary = summary;
      emit(entry);
      continue;
    }

    if (choice.tool === "verify" && need) {
      const m = s.matches[need.id];
      const r = await verify(model, contract, { need, match: m, note: input.note });
      addStep(r);
      if (isError(r)) {
        entry.ok = false; entry.summary = r.error; emit(entry);
        status = "blocked"; message = r.error; break;
      }
      if (r.findings.some((f) => f.severity === "error")) {
        entry.ok = false;
        entry.summary = `The tree for \"${need.title}\" still has errors after ${r.attempts.length} attempt${r.attempts.length === 1 ? "" : "s"}.`;
        emit(entry);
        status = "blocked";
        message = `The agent could not build \"${need.title}\" cleanly after ${r.attempts.length} attempts. Fix it in the Verify step.`;
        pending = { key: `verify:${need.id}`, result: r };
        break;
      }
      s.trees = { ...s.trees, [need.id]: r.proposal };
      const summary = `${m.components.join(", ")} for "${need.title}"${r.attempts.length > 1 ? ` after ${r.attempts.length} attempts` : ""}`;
      decisions.push({ step: "verify", needId: need.id, action: "agent", summary });
      history.push(`verify ${need.id} → ${m.components.join(", ")}`);
      entry.summary = summary;
      emit(entry);
      continue;
    }

    if (choice.tool === "propose" && need) {
      const r = await propose(model, contract, { need, note: input.note });
      addStep(r);
      if (isError(r)) {
        entry.ok = false; entry.summary = r.error; emit(entry);
        status = "blocked"; message = r.error; break;
      }
      const hasErrors = r.findings.some((f) => f.severity === "error");
      const spec = r.proposal as { name?: string; id?: string } | undefined;
      entry.ok = !hasErrors;
      entry.summary = hasErrors
        ? `Drafted ${spec?.name ?? "a new component"}, but it still has errors.`
        : `Drafted a new spec: ${spec?.name ?? "?"} (${spec?.id ?? "?"}). Waiting for review.`;
      emit(entry);
      status = "review";
      message = hasErrors
        ? `The agent drafted a spec for "${need.title}", but it still has errors. Fix them in Review new.`
        : `The agent drafted a new spec for "${need.title}". Review it in Review new.`;
      pending = { key: `propose:${need.id}`, result: r };
      break;
    }

    // The checker should have rejected any other pick; this is a safety net.
    entry.ok = false;
    entry.summary = `The agent picked "${choice.tool}" without a target need.`;
    emit(entry);
    status = "blocked";
    message = entry.summary;
    break;
  }

  if (status === "stopped" && !message) message = `The agent stopped after ${maxTurns} steps. Run it again to continue.`;

  return {
    status,
    message,
    ...(question ? { question } : {}),
    session: { needs: s.needs, matches: s.matches, trees: s.trees },
    decisions,
    trace,
    ...(pending ? { pending } : {}),
    usage,
    calls,
  };
}

