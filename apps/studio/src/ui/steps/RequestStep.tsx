import { useState } from "react";
import { isError, type Need } from "../../core/types.js";
import type { StepProps } from "../App.js";
import { useStep } from "../useStep.js";
import { isRecording, isReplay, replayRequest, setRecordedRequest } from "../replay.js";
import { ErrorBox, Working } from "./common.js";

const EXAMPLES = [
  {
    title: "Account settings",
    request: "Account settings page: the user's avatar and name at the top, name and email fields, a checkbox to get product updates by email, a badge showing their plan, a bar showing how much storage they've used, and a save button that shows a saving status.",
  },
  {
    title: "Team invite",
    request: "A card to invite a teammate: an email field, a role picker (viewer, editor, admin), a send button, and a list of pending invites each with the person's avatar and an expiry countdown.",
  },
];

export function RequestStep({ saved, update, decide, onUsage, onAuth }: StepProps) {
  const [title, setTitle] = useState(saved.session.title || (isReplay() ? replayRequest().title : ""));
  const [request, setRequest] = useState(saved.session.request || (isReplay() ? replayRequest().request : ""));
  const call = useStep<Need[]>("breakdown", "breakdown", saved, update, onUsage, onAuth);
  // Kept in the session as you type, so the agent bar can start from here.
  const remember = (patch: { title?: string; request?: string }) => update((s) => ({ ...s, session: { ...s.session, ...patch } }));

  const submit = async () => {
    if (isRecording()) setRecordedRequest(title, request);
    const res = await call.run({ request });
    if (res && !isError(res)) {
      decide(
        { step: "request", action: "approve", summary: `Submitted "${title}"` },
        (s) => ({ ...s, stage: "breakdown", session: { ...s.session, title, request } })
      );
    }
  };

  return (
    <section className="step">
      <header className="step-head">
        <h2>What do you need to build?</h2>
        <p className="step-intro">Describe the screen or feature in plain words. The model breaks it into pieces, matches them to the design system, and the checker verifies every proposal before you approve it.</p>
      </header>
      <div className="request-form">
        <label htmlFor="request-title">
          <span>Title</span>
          <input id="request-title" name="title" value={title} onChange={(e) => { setTitle(e.target.value); remember({ title: e.target.value }); }} placeholder="Account settings" />
        </label>
        <label htmlFor="request-body">
          <span>Request</span>
          <textarea id="request-body" name="request" rows={6} value={request} onChange={(e) => { setRequest(e.target.value); remember({ request: e.target.value }); }} placeholder="A settings page where the user can…" />
        </label>
        <div className="row">
          <button className="btn primary" disabled={!title.trim() || !request.trim() || call.busy} onClick={submit}>
            Break it down
          </button>
          <span className="muted small">Try an example:</span>
          {EXAMPLES.map((ex) => (
            <button key={ex.title} className="btn small" onClick={() => { setTitle(ex.title); setRequest(ex.request); remember({ title: ex.title, request: ex.request }); }}>
              {ex.title}
            </button>
          ))}
        </div>
        {call.busy && <Working what="The model is breaking the request into needs…" />}
        {call.error && <ErrorBox message={call.error} onRetry={submit} />}
      </div>
    </section>
  );
}
