import type { EmailKind } from "../types";

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export interface Rendered { subject: string; text: string; html: string }
const wrap = (text: string): Rendered["html"] => `<div style="font-family:system-ui,sans-serif;line-height:1.5;white-space:pre-wrap">${esc(text)}</div>`;
const mk = (subject: string, text: string): Rendered => ({ subject, text, html: wrap(text) });

export interface Ctx {
  invite_id: string; campaign: string; deliverables: string; deadline: string;
  name: string; creator_email: string; standard_fee: number; max_fee: number; current_offer: number;
}
const hi = (c: Ctx) => `Hi ${c.name || "there"},`;
const sign = "\n\nWarm regards,\nGlowleaf Partnerships";

export function renderCreatorEmail(kind: EmailKind, c: Ctx, o: { fee?: number; request?: string } = {}): Rendered {
  const id = `[${c.invite_id}]`;
  switch (kind) {
    case "INVITE":
      return mk(`${id} Collaboration invite: ${c.campaign}`,
        `${hi(c)}\n\nWe'd love to work with you on "${c.campaign}".\n\nDeliverables: ${c.deliverables}\nPost by: ${c.deadline}\nFee offered: ${inr(c.standard_fee)}\n\nReply yes to confirm, or tell us your fee.${sign}`);
    case "CONFIRM": {
      const fee = o.fee ?? c.current_offer;
      return mk(`${id} Confirmed: ${c.campaign} at ${inr(fee)}`,
        `${hi(c)}\n\nWonderful, it's confirmed.\n\nCampaign: ${c.campaign}\nFee: ${inr(fee)}\nDeliverables: ${c.deliverables}\nPost by: ${c.deadline}\n\nOur brand manager will be in touch with the next steps.${sign}`);
    }
    case "COUNTER_MAX":
      return mk(`${id} Re: ${c.campaign} — our best offer`,
        `${hi(c)}\n\nThanks for coming back to us. The most we can offer for this campaign is ${inr(c.max_fee)}.\n\nReply yes to confirm.${sign}`);
    case "POLITE_NO":
      return mk(`${id} Re: ${c.campaign}`,
        `${hi(c)}\n\nThank you so much for your time and interest. ${inr(c.max_fee)} is our limit for this campaign, so we can't go ahead this time. We'd love to work together again in future.${sign}`);
    case "CLARIFY":
      return mk(`${id} Re: ${c.campaign} — quick check`,
        `${hi(c)}\n\nJust to be sure we've understood you:\n\nFee on offer: ${inr(c.current_offer)}\nDeliverables: ${c.deliverables}\nPost by: ${c.deadline}\n\nCould you reply with yes, no, or the fee you'd like?${sign}`);
    case "REMINDER":
      return mk(`${id} Reminder: ${c.campaign} collaboration`,
        `${hi(c)}\n\nA quick nudge about our invite for "${c.campaign}". Our current offer is ${inr(c.current_offer)} for ${c.deliverables}. Reply yes to confirm, or tell us your fee.${sign}`);
    case "HOLDING":
      return mk(`${id} Re: ${c.campaign}`,
        `${hi(c)}\n\nThanks. I've passed your question about ${o.request ?? "your request"} to our brand manager, who will get back to you directly.${sign}`);
    default:
      throw new Error(`Not a creator email kind: ${kind}`);
  }
}

export function renderEscalation(c: Ctx, o: { request?: string; quote?: string | null }): Rendered {
  return mk(`ESCALATION [${c.invite_id}]`,
    `A creator asked for something outside the approved brief.\n\nCreator: ${c.name || "(no name)"} <${c.creator_email}>\nInvite: ${c.invite_id}\nCampaign: ${c.campaign}\nDeliverables: ${c.deliverables}\nCurrent offer: ${inr(c.current_offer)}\nMaximum approved: ${inr(c.max_fee)}\nRequest type: ${o.request ?? "other"}\nWhat they asked: "${o.quote ?? ""}"\n\nThe system has not agreed to or refused this. Please reply to the creator directly.`);
}

export function renderSummary(lines: string[]): Rendered {
  const text = lines.join("\n");
  return { subject: "Creator outreach summary", text, html: `<pre style="font-family:ui-monospace,monospace">${esc(text)}</pre>` };
}

export function fileErrorSubject(inviteIds: string[]): string {
  const ids = [...new Set(inviteIds)];
  const shown = ids.slice(0, 3).join(", ");
  const tag = !ids.length ? "ROSTER" : ids.length > 3 ? `${shown}, +${ids.length - 3}` : shown;
  return `[${tag}] Roster file rejected — nothing was sent to creators`;
}

export function renderFileError(errors: { message: string }[], inviteIds: string[]): Rendered {
  return mk(fileErrorSubject(inviteIds),
    `Your roster file was rejected. Nothing was sent to creators.\n\n${errors.map((e, i) => `${i + 1}. ${e.message}`).join("\n")}\n\nFix the file and upload it again.`);
}
