import { decide } from "./decide";
import { renderCreatorEmail, renderEscalation } from "../email/templates";
import { replyToFor, sendEmail, type Sent } from "../email/send";
import { ctxOf, type InvRow } from "./repo";
import type { EmailIntent, InvitationState } from "../types";

/** Render and send the EmailIntents produced by decide()/tick for one invitation. */
export async function dispatch(inv: InvRow, next: InvitationState, intents: EmailIntent[]): Promise<Sent[]> {
  const ctx = { ...ctxOf(inv), current_offer: next.current_offer };
  const sent: Sent[] = [];
  for (const e of intents) {
    if (e.to === "manager") {
      sent.push(await sendEmail({ campaign_id: inv.campaign_id, invitation_id: inv.id, kind: "ESCALATION", to: inv.manager_email, rendered: renderEscalation(ctx, { request: e.request, quote: e.quote }) }));
    } else {
      sent.push(await sendEmail({ campaign_id: inv.campaign_id, invitation_id: inv.id, kind: e.kind, to: inv.creator_email, replyTo: replyToFor(inv.id), rendered: renderCreatorEmail(e.kind, ctx, { fee: e.fee, request: e.request }) }));
    }
  }
  return sent;
}
export { decide };
