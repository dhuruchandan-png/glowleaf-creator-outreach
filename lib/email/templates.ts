import type { EmailKind } from "../types";

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export interface Rendered { subject: string; text: string; html: string }

// Copy rules (enforced by tests/templates.test.ts): short plain notes a person would type. A greeting, one or two
// sentences, a sign-off. No bullet blocks, no filler openers, no exclamation marks, no em dashes in bodies.
// Subjects and the key sentences are fixed by the brief (§10).
type Block = string | { list: string[] };

function compose(subject: string, blocks: Block[], sign = true): Rendered {
  const text = blocks
    .map((b) => (typeof b === "string" ? b : b.list.map((x, i) => `${i + 1}. ${x}`).join("\n")))
    .join("\n\n") + (sign ? "\n\nBest,\nGlowleaf Partnerships" : "");
  const inner = blocks
    .map((b) => (typeof b === "string" ? `<p style="margin:0 0 14px">${esc(b)}</p>` : `<ol style="margin:0 0 14px;padding-left:22px">${b.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>`))
    .join("") + (sign ? `<p style="margin:0">Best,<br>Glowleaf Partnerships</p>` : "");
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2328;max-width:560px">${inner}</div>`;
  return { subject, text, html };
}

export interface Ctx {
  invite_id: string; campaign: string; deliverables: string; deadline: string;
  name: string; creator_email: string; standard_fee: number; max_fee: number; current_offer: number;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** 2026-12-15 reads as "15 December 2026"; anything that is not a plain ISO date is left exactly as the file gave it. */
export function niceDate(s: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return s;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const real = new Date(Date.UTC(y, mo - 1, d));
  return real.getUTCFullYear() === y && real.getUTCMonth() === mo - 1 && real.getUTCDate() === d ? `${d} ${MONTHS[mo - 1]} ${y}` : s;
}
/** "Riya Kapoor" -> "Riya", "Dr Mehta" -> "Dr Mehta", "RIYA KAPOOR" -> "Riya". */
export function firstName(name: string): string {
  const t = name.trim().split(/\s+/).filter(Boolean);
  if (!t.length) return "there";
  const w = /^(mr|mrs|ms|miss|dr|prof)\.?$/i.test(t[0]) && t[1] ? `${t[0]} ${t[1]}` : t[0];
  return w.length > 2 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w;
}
const joinList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const hi = (c: Ctx) => `Hi ${firstName(c.name)},`;

export function renderCreatorEmail(kind: EmailKind, c: Ctx, o: { fee?: number; request?: string } = {}): Rendered {
  const id = `[${c.invite_id}]`;
  const by = niceDate(c.deadline);
  switch (kind) {
    case "INVITE":
      return compose(`${id} Collaboration invite: ${c.campaign}`, [
        hi(c),
        `Glowleaf is lining up creators for the ${c.campaign}, and we'd like you to make ${c.deliverables} for it, posted by ${by}. We're offering ${inr(c.standard_fee)}. Reply yes to confirm, or tell us your fee.`,
      ]);
    case "CONFIRM": {
      const fee = o.fee ?? c.current_offer;
      return compose(`${id} Confirmed: ${c.campaign} at ${inr(fee)}`, [
        hi(c),
        `That's confirmed, thanks. ${inr(fee)} for ${c.deliverables} on the ${c.campaign}, posted by ${by}. Our brand manager will be in touch with the next steps.`,
      ]);
    }
    case "COUNTER_MAX":
      return compose(`${id} Re: ${c.campaign} — our best offer`, [
        hi(c),
        `Thanks for coming back to us. The most we can offer for this campaign is ${inr(c.max_fee)}. Reply yes to confirm.`,
      ]);
    case "POLITE_NO":
      return compose(`${id} Re: ${c.campaign}`, [
        hi(c),
        `Thanks for taking the time to look at this. ${inr(c.max_fee)} is our limit for this campaign, so we can't go ahead this time, but we'd like to work together again.`,
      ]);
    case "CLARIFY":
      return compose(`${id} Re: ${c.campaign} — quick check`, [
        hi(c),
        `Sorry, we weren't sure if that was a yes. The offer is ${inr(c.current_offer)} for ${c.deliverables}, posted by ${by}. Could you reply with yes, no, or the fee you'd like?`,
      ]);
    case "REMINDER":
      return compose(`${id} Reminder: ${c.campaign} collaboration`, [
        hi(c),
        `A quick nudge on the ${c.campaign}: ${inr(c.current_offer)} for ${c.deliverables}, posted by ${by}. Let us know if you're in. If we don't hear back, we'll take it as a no and won't follow up again.`,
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

const REQUEST_WORDS: Record<string, string> = { exclusivity: "exclusivity", ad_usage: "using the content in ads", other_terms: "other terms" };

export function renderEscalation(c: Ctx, o: { request?: string; quote?: string | null }): Rendered {
  const asked = joinList((o.request ?? "other terms").split(/,\s*/).map((r) => REQUEST_WORDS[r] ?? r));
  return compose(`ESCALATION [${c.invite_id}]`, [
    `${c.name || "(no name)"} <${c.creator_email}> replied on ${c.invite_id} (${c.campaign}, ${c.deliverables}) asking about ${asked}.`,
    ...(o.quote ? [`They wrote: "${o.quote}"`] : []),
    `The current offer is ${inr(c.current_offer)} and the approved maximum is ${inr(c.max_fee)}. The system has not agreed to or refused this. Please reply to the creator directly.`,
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
