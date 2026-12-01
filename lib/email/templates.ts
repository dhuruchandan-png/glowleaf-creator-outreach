import type { EmailKind } from "../types";

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export interface Rendered { subject: string; text: string; html: string }

// Copy rules (enforced by tests/templates.test.ts): plain sentences, one ask per email, no filler openers,
// no exclamation marks, no em dashes in bodies. Subjects and the key sentences are fixed by the brief (§10).
type Block = string | { details: [string, string][] } | { list: string[] };

function compose(subject: string, blocks: Block[], sign = true): Rendered {
  const text = blocks
    .map((b) => (typeof b === "string" ? b : "details" in b ? b.details.map(([k, v]) => `  ${k}: ${v}`).join("\n") : b.list.map((x, i) => `${i + 1}. ${x}`).join("\n")))
    .join("\n\n") + (sign ? "\n\nBest,\nGlowleaf Partnerships" : "");
  const inner = blocks
    .map((b) =>
      typeof b === "string"
        ? `<p style="margin:0 0 14px">${esc(b)}</p>`
        : "details" in b
          ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 14px;border-left:3px solid #d0d7de"><tbody>${b.details
              .map(([k, v]) => `<tr><td style="padding:3px 12px;border:0;color:#57606a;white-space:nowrap">${esc(k)}</td><td style="padding:3px 0;border:0;font-weight:600">${esc(v)}</td></tr>`)
              .join("")}</tbody></table>`
          : `<ol style="margin:0 0 14px;padding-left:22px">${b.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>`,
    )
    .join("") + (sign ? `<p style="margin:0">Best,<br>Glowleaf Partnerships</p>` : "");
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2328;max-width:560px">${inner}</div>`;
  return { subject, text, html };
}

export interface Ctx {
  invite_id: string; campaign: string; deliverables: string; deadline: string;
  name: string; creator_email: string; standard_fee: number; max_fee: number; current_offer: number;
}
const hi = (c: Ctx) => `Hi ${c.name || "there"},`;

export function renderCreatorEmail(kind: EmailKind, c: Ctx, o: { fee?: number; request?: string } = {}): Rendered {
  const id = `[${c.invite_id}]`;
  switch (kind) {
    case "INVITE":
      return compose(`${id} Collaboration invite: ${c.campaign}`, [
        hi(c),
        `Glowleaf is a skincare brand based in Mumbai. We're putting together the ${c.campaign} campaign and would like you to be part of it.`,
        { details: [["Deliverables", c.deliverables], ["Post by", c.deadline], ["Fee offered", inr(c.standard_fee)]] },
        "Reply yes to confirm, or tell us your fee.",
        "If this isn't for you, just say so and we won't email you again.",
      ]);
    case "CONFIRM": {
      const fee = o.fee ?? c.current_offer;
      return compose(`${id} Confirmed: ${c.campaign} at ${inr(fee)}`, [
        hi(c),
        `Thanks, that's confirmed at ${inr(fee)}.`,
        { details: [["Campaign", c.campaign], ["Deliverables", c.deliverables], ["Post by", c.deadline], ["Fee", inr(fee)]] },
        "Our brand manager will be in touch with the next steps.",
      ]);
    }
    case "COUNTER_MAX":
      return compose(`${id} Re: ${c.campaign} — our best offer`, [
        hi(c),
        `Thanks for coming back to us. The most we can offer for this campaign is ${inr(c.max_fee)}. Reply yes to confirm.`,
        `Everything else stays as in our invite: ${c.deliverables}, posted by ${c.deadline}.`,
      ]);
    case "POLITE_NO":
      return compose(`${id} Re: ${c.campaign}`, [
        hi(c),
        `Thanks for taking the time to look at this. ${inr(c.max_fee)} is our limit for this campaign, so we can't go ahead this time. We hope to work together again.`,
      ]);
    case "CLARIFY":
      return compose(`${id} Re: ${c.campaign} — quick check`, [
        hi(c),
        "Thanks for your reply. To make sure we're on the same page, here is the offer again:",
        { details: [["Fee on offer", inr(c.current_offer)], ["Deliverables", c.deliverables], ["Post by", c.deadline]] },
        "Could you reply with yes, no, or the fee you'd like?",
      ]);
    case "REMINDER":
      return compose(`${id} Reminder: ${c.campaign} collaboration`, [
        hi(c),
        `A quick follow-up on the ${c.campaign} invite: ${inr(c.current_offer)} for ${c.deliverables}, posted by ${c.deadline}.`,
        "Reply yes to confirm, or tell us your fee. If we don't hear from you, we'll assume you're unavailable and won't contact you again about this campaign.",
      ]);
    case "HOLDING":
      return compose(`${id} Re: ${c.campaign}`, [
        hi(c),
        `Thanks. I've passed your question about ${o.request ?? "your request"} to our brand manager, who will get back to you directly.`,
      ]);
    default:
      throw new Error(`Not a creator email kind: ${kind}`);
  }
}

const REQUEST_WORDS: Record<string, string> = { exclusivity: "exclusivity", ad_usage: "use of the content in ads", other_terms: "other terms" };

export function renderEscalation(c: Ctx, o: { request?: string; quote?: string | null }): Rendered {
  const asked = (o.request ?? "other").split(/,\s*/).map((r) => REQUEST_WORDS[r] ?? r).join(", ");
  return compose(`ESCALATION [${c.invite_id}]`, [
    `${c.invite_id} needs your decision. The creator asked for something outside the approved brief.`,
    {
      details: [
        ["Creator", `${c.name || "(no name)"} <${c.creator_email}>`], ["Invite", c.invite_id], ["Campaign", c.campaign], ["Deliverables", c.deliverables],
        ["Current offer", inr(c.current_offer)], ["Maximum approved", inr(c.max_fee)], ["Request type", asked], ["What they asked", `"${o.quote ?? ""}"`],
      ],
    },
    "The system has not agreed to or refused this. Please reply to the creator directly.",
  ], false);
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
  return compose(fileErrorSubject(inviteIds), [
    "Your roster file was rejected. Nothing was sent to creators.",
    { list: errors.map((e) => e.message) },
    "Fix the file and upload it again.",
  ], false);
}
