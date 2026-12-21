import { designApproved } from "./design.js";
import type { MatchOutcome, Need, Session } from "./types.js";

export interface QueueItem {
  need: Need;
  match: MatchOutcome;
}

const queue = (session: Session, pick: (m: MatchOutcome) => boolean): QueueItem[] =>
  session.needs.flatMap((need) => {
    const match = session.matches[need.id];
    return match && pick(match) ? [{ need, match }] : [];
  });

/** Reuse and compose needs: the tree is verified against the design system. */
export function verifyQueue(session: Session): QueueItem[] {
  return queue(session, (m) => m.kind !== "gap");
}

/** Gap needs: nothing exists, so a new component spec is created and reviewed. */
export function gapQueue(session: Session): QueueItem[] {
  return queue(session, (m) => m.kind === "gap");
}

/** After the last verified need, go to the new components if there are any, else to the hand-off. */
export const afterVerify = (session: Session): "create" | "handoff" => (gapQueue(session).length > 0 ? "create" : "handoff");

/** Approved new specs: each one needs a designer and a Figma component before the hand-off. */
export function designQueue(session: Session): QueueItem[] {
  return gapQueue(session).filter((item) => session.specs[item.need.id] !== undefined);
}

/** After the last new spec, the designer stage, unless there is nothing new to design. */
export const afterCreate = (session: Session): "design" | "handoff" => (designQueue(session).length > 0 ? "design" : "handoff");

/** New components whose design has not come back from Figma yet. Empty means the hand-off is open. */
export function designsPending(session: Session): Need[] {
  return designQueue(session)
    .filter((item) => !designApproved(session.designs?.[item.need.id]))
    .map((item) => item.need);
}
