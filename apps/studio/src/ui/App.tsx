import { useCallback, useEffect, useMemo, useState } from "react";
import { PRODUCT_NAME } from "@dvl/core/brand";
import type { Usage } from "../core/types.js";
import { ApiError, AuthError, api, type ContractResponse } from "./api.js";
import { Setup } from "./Setup.js";
import { getSettings, PROVIDER_OPTIONS, saveSettings, targetChanged, type Settings } from "./settings.js";
import { exportRecording, isAgentReplay, isRecording, isReplay, resetReplay } from "./replay.js";
import { parseSaved, useSession, type Saved, type Stage } from "./session-store.js";
import { RequestStep } from "./steps/RequestStep.js";
import { BreakdownStep } from "./steps/BreakdownStep.js";
import { MatchStep } from "./steps/MatchStep.js";
import { gapQueue, verifyQueue } from "../core/queues.js";
import { CreateStep, VerifyStep } from "./steps/BuildStep.js";
import { DesignStep } from "./steps/DesignStep.js";
import { HandoffStep } from "./steps/HandoffStep.js";
import { AgentBar } from "./AgentBar.js";
import { InfoChip } from "./InfoChip.js";

const STAGES: { id: Stage; label: string }[] = [
  { id: "request", label: "Request" },
  { id: "breakdown", label: "Breakdown" },
  { id: "match", label: "Scan" },
  { id: "verify", label: "Verify" },
  { id: "create", label: "Review new" },
  { id: "design", label: "Design" },
  { id: "handoff", label: "Storybook" },
];

export interface StepProps {
  saved: Saved;
  contract: ContractResponse;
  update: (fn: (s: Saved) => Saved) => void;
  decide: ReturnType<typeof useSession>["decide"];
  onUsage: (u: Usage) => void;
  /** A key is missing or was rejected: reopen the setup screen with this message. */
  onAuth: (message?: string) => void;
}

export function App() {
  const { saved, update, decide, reset, replace } = useSession();
  const [setup, setSetup] = useState<{ open: boolean; message?: string }>(() => ({ open: !isReplay() && !getSettings() }));
  const [contract, setContract] = useState<ContractResponse>();
  const [contractError, setContractError] = useState<string>();
  const [usage, setUsage] = useState<Usage>({ inputTokens: 0, outputTokens: 0 });
  const [showLog, setShowLog] = useState(false);

  const onAuth = useCallback((message?: string) => setSetup({ open: true, message }), []);
  const onUsage = useCallback((u: Usage) => setUsage((t) => ({ inputTokens: t.inputTokens + u.inputTokens, outputTokens: t.outputTokens + u.outputTokens })), []);

  const loadContract = useCallback(async () => {
    setContractError(undefined);
    try {
      setContract(await api<ContractResponse>("contract", {}));
    } catch (err) {
      if (err instanceof AuthError) setSetup({ open: true, message: err.message });
      else setContractError(err instanceof ApiError ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    if (!setup.open) void loadContract();
  }, [setup.open, loadContract]);

  useEffect(() => {
    if (!showLog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowLog(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showLog]);

  const saveSetup = (next: Settings) => {
    const changed = targetChanged(getSettings(), next);
    if (changed && saved.session.log.length > 0 && !window.confirm("Switch design system? This session is cleared.")) return;
    saveSettings(next);
    if (changed) {
      resetReplay();
      reset();
    }
    setContract(undefined);
    setSetup({ open: false });
  };

  const props: StepProps | undefined = useMemo(
    () => (contract ? { saved, contract, update, decide, onUsage, onAuth } : undefined),
    [contract, saved, update, decide, onUsage, onAuth]
  );

  if (setup.open) return <Setup message={setup.message} onSave={saveSetup} onCancel={getSettings() ? () => setSetup({ open: false }) : undefined} />;

  const stageIndex = STAGES.findIndex((s) => s.id === saved.stage);
  const verifying = verifyQueue(saved.session);
  const creating = gapQueue(saved.session);

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <strong>{PRODUCT_NAME}</strong>
          <span className="tagline">The model proposes. {PRODUCT_NAME} checks. You decide.</span>
        </div>
        <div className="meta">
          {contract && (
            <InfoChip label={`${contract.ref} · ${contract.specs.length} components`} title="Design system contract">
              <p>The GitHub repository, commit, and component specs that {PRODUCT_NAME} checks every proposal against.</p>
              <p className="muted">Loaded from <code>{contract.ref}</code> ({contract.specs.length} component spec{contract.specs.length === 1 ? "" : "s"}).</p>
            </InfoChip>
          )}
          {!isReplay() && (
            <InfoChip label={modelLabel(getSettings())} title="Model provider">
              <p>The AI provider and model generating proposals for this session. Calls use your own API key from Settings; the server stores nothing.</p>
            </InfoChip>
          )}
          <InfoChip label={`${saved.session.calls} model call${saved.session.calls === 1 ? "" : "s"}`} title="Model calls">
            <p>Total requests sent to the model in this session, including agent tool picks and automatic retries when the checker sends a bad proposal back.</p>
            <p className="muted">Current total: <strong>{saved.session.calls}</strong></p>
          </InfoChip>
          <InfoChip label={`${(usage.inputTokens + usage.outputTokens).toLocaleString()} tokens`} title="Tokens used">
            <p>Total text units billed by the model provider across this session. Input tokens include your request and the design system specs; output tokens are the model's replies.</p>
            <p className="muted">
              {usage.inputTokens.toLocaleString()} in · {usage.outputTokens.toLocaleString()} out
            </p>
          </InfoChip>
          {!isReplay() && <button className="btn small" onClick={() => setSetup({ open: true })}>Settings</button>}
          <button className="btn small" onClick={() => setShowLog((v) => !v)}>Decision log ({saved.session.log.length})</button>
          <button className="btn small" onClick={() => exportSession(saved)}>Export</button>
          {isRecording() && <button className="btn small" onClick={exportRecording}>Export recording</button>}
          <ImportButton onLoad={replace} />
          <button className="btn small" onClick={() => { if (saved.session.log.length === 0 || window.confirm("Start a new session? This one is cleared.")) { resetReplay(); reset(); } }}>New</button>
        </div>
      </header>
      {isReplay() && (
        <div className="banner">
          {isAgentReplay()
            ? "Replay of a recorded agent run. Click Run agent to watch the checker reject, self-repair, ask a question, and stop at Review new."
            : "Replay of a recorded session. Nothing is sent to the model or GitHub."}
        </div>
      )}

      <ol className="rail">
        {STAGES.map((s, i) => (
          <li key={s.id} className={i < stageIndex ? "done" : i === stageIndex ? "current" : ""}>
            <span className="dot">{i + 1}</span>
            {s.label}
            {s.id === "verify" && saved.stage === "verify" && verifying.length > 0 && <span className="sub"> {Math.min(saved.cursor + 1, verifying.length)}/{verifying.length}</span>}
            {s.id === "create" && saved.stage === "create" && creating.length > 0 && <span className="sub"> {Math.min(saved.createCursor + 1, creating.length)}/{creating.length}</span>}
          </li>
        ))}
      </ol>

      <main className="main">
        {contractError && (
          <div className="error-box">
            <p>{contractError}</p>
            <div className="row">
              <button className="btn" onClick={loadContract}>Retry</button>
              {!isReplay() && <button className="btn" onClick={() => setSetup({ open: true })}>Settings</button>}
            </div>
          </div>
        )}
        {!contract && !contractError && <p className="loading">Loading the design system…</p>}
        {props && (!isReplay() || isAgentReplay()) && <AgentBar {...props} />}
        {props && saved.stage === "request" && <RequestStep {...props} />}
        {props && saved.stage === "breakdown" && <BreakdownStep {...props} />}
        {props && saved.stage === "match" && <MatchStep {...props} />}
        {props && saved.stage === "verify" && <VerifyStep {...props} />}
        {props && saved.stage === "create" && <CreateStep {...props} />}
        {props && saved.stage === "design" && <DesignStep {...props} />}
        {props && saved.stage === "handoff" && <HandoffStep {...props} />}
      </main>

      {showLog && (
        <aside className="log" aria-label="Decision log">
          <div className="log-head">
            <h3>Decision log</h3>
            <button type="button" className="btn small" aria-label="Close decision log" onClick={() => setShowLog(false)}>×</button>
          </div>
          {saved.session.log.length === 0 ? <p className="muted">No decisions yet.</p> : (
            <ol>
              {saved.session.log.map((d, i) => (
                <li key={i}>
                  <strong>{d.step}</strong> · {d.action}
                  <div>{d.summary}</div>
                  {d.note && <div className="muted">Note: “{d.note}”</div>}
                </li>
              ))}
            </ol>
          )}
        </aside>
      )}
    </div>
  );
}

function modelLabel(s: Settings | undefined): string {
  if (!s) return "no model";
  const provider = PROVIDER_OPTIONS.find((p) => p.id === s.provider)?.label ?? s.provider;
  return s.model ? `${provider} · ${s.model}` : provider;
}

function exportSession(saved: Saved) {
  const blob = new Blob([JSON.stringify(saved, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `studio-session-${saved.session.id}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function ImportButton({ onLoad }: { onLoad: (s: Saved) => void }) {
  return (
    <label className="btn small file">
      Import
      <input
        id="import-session"
        name="importSession"
        type="file"
        accept="application/json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const saved = parseSaved(await file.text());
          if (saved) onLoad(saved);
          else window.alert("That file is not a Studio session.");
          e.target.value = "";
        }}
      />
    </label>
  );
}
