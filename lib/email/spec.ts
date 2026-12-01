import { firstName, inr, niceDate, renderCreatorEmail, renderEscalation, renderFileError, renderSummary, type Ctx, type Rendered } from "./templates";

/** What the brief (§10) fixes for every email, plus the house copy rules. Used by the tests and by the /emails preview. */
export type SpecKind = "INVITE" | "CONFIRM" | "COUNTER_MAX" | "POLITE_NO" | "CLARIFY" | "REMINDER" | "HOLDING" | "ESCALATION" | "SUMMARY" | "FILE_ERROR";
export const SPEC_KINDS: SpecKind[] = ["INVITE", "CONFIRM", "COUNTER_MAX", "POLITE_NO", "CLARIFY", "REMINDER", "HOLDING", "ESCALATION", "SUMMARY", "FILE_ERROR"];
export const KIND_LABEL: Record<SpecKind, string> = {
  INVITE: "Invite to creator", CONFIRM: "Deal confirmed", COUNTER_MAX: "Counter at the approved maximum", POLITE_NO: "Polite no",
  CLARIFY: "Clarification (asked once)", REMINDER: "Reminder (sent once)", HOLDING: "Holding note (escalated request)",
  ESCALATION: "Escalation to the manager", SUMMARY: "Summary to the manager", FILE_ERROR: "Rejected roster file",
};

export const SAMPLE: Ctx = {
  invite_id: "INV-001", campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", deadline: "2026-12-15",
  name: "Riya Kapoor", creator_email: "riya.kapoor@example.com", standard_fee: 10000, max_fee: 14000, current_offer: 10000,
};
export const SAMPLE_QUOTE = "Yes, but I need exclusivity and to reuse it in ads";
export const SAMPLE_SUMMARY = ["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"];
export const SAMPLE_ERRORS = [{ message: "Invitations row 3: creator C099 is not in the Creators sheet." }, { message: "Creators row 5: C004 has no email address." }];

export function renderSample(kind: SpecKind, c: Ctx = SAMPLE): Rendered {
  switch (kind) {
    case "CONFIRM": return renderCreatorEmail(kind, c, { fee: 12000 });
    case "COUNTER_MAX": return renderCreatorEmail(kind, c, { fee: c.max_fee });
    case "HOLDING": return renderCreatorEmail(kind, c, { request: "exclusivity" });
    case "ESCALATION": return renderEscalation({ ...c, current_offer: c.standard_fee }, { request: "exclusivity, ad_usage", quote: SAMPLE_QUOTE });
    case "SUMMARY": return renderSummary(SAMPLE_SUMMARY);
    case "FILE_ERROR": return renderFileError(SAMPLE_ERRORS, ["INV-003"]);
    default: return renderCreatorEmail(kind, c);
  }
}

const id = (c: Ctx) => `[${c.invite_id}]`;
export const expectedSubject = (kind: SpecKind, c: Ctx, fee = 12000): string | null => ({
  INVITE: `${id(c)} Collaboration invite: ${c.campaign}`,
  CONFIRM: `${id(c)} Confirmed: ${c.campaign} at ${inr(fee)}`,
  COUNTER_MAX: `${id(c)} Re: ${c.campaign} — our best offer`,
  POLITE_NO: `${id(c)} Re: ${c.campaign}`,
  CLARIFY: `${id(c)} Re: ${c.campaign} — quick check`,
  REMINDER: `${id(c)} Reminder: ${c.campaign} collaboration`,
  HOLDING: `${id(c)} Re: ${c.campaign}`,
  ESCALATION: `ESCALATION ${id(c)}`,
  SUMMARY: "Creator outreach summary",
  FILE_ERROR: null, // §4: depends on which invites had errors
} as Record<SpecKind, string | null>)[kind];

export const requiredPhrases = (kind: SpecKind, c: Ctx, fee = 12000): string[] => ({
  INVITE: ["Reply yes to confirm, or tell us your fee.", c.deliverables, niceDate(c.deadline), inr(c.standard_fee), c.campaign, `Hi ${firstName(c.name)},`],
  CONFIRM: [inr(fee), c.deliverables, niceDate(c.deadline), "brand manager"],
  COUNTER_MAX: [`The most we can offer for this campaign is ${inr(c.max_fee)}. Reply yes to confirm.`],
  POLITE_NO: [`${inr(c.max_fee)} is our limit for this campaign`, "can't go ahead this time", "work together again"],
  CLARIFY: [inr(c.current_offer), c.deliverables, niceDate(c.deadline), "Could you reply with yes, no, or the fee you'd like?"],
  REMINDER: [inr(c.current_offer), c.deliverables],
  HOLDING: ["Thanks. I've passed your question about exclusivity to our brand manager, who will get back to you directly."],
  ESCALATION: [c.name, c.creator_email, c.campaign, c.deliverables, inr(c.standard_fee), inr(c.max_fee), SAMPLE_QUOTE, "The system has not agreed to or refused this. Please reply to the creator directly."],
  SUMMARY: SAMPLE_SUMMARY,
  FILE_ERROR: ["Nothing was sent to creators", "Fix the file and upload it again."],
} as Record<SpecKind, string[]>)[kind];

const FORBIDDEN: Partial<Record<SpecKind, [string, RegExp]>> = {
  COUNTER_MAX: ["No mention of audience size or other offers", /follower|audience|another brand|other offer/i],
  HOLDING: ["Neither agrees nor refuses", /\bconfirm|\bagree|can't go ahead|decline|unfortunately/i],
};
const CREATOR_KINDS: SpecKind[] = ["INVITE", "CONFIRM", "COUNTER_MAX", "POLITE_NO", "CLARIFY", "REMINDER", "HOLDING"];
const FILLER = /hope (this|you)|thrilled|delighted|excited|don'?t hesitate|feel free|circle back|touch base|valued|reach(ing)? out|synerg|(warm|kind|best) regards|on the same page|we'd love|wonderful|please note|rest assured/i;
const bodyOf = (text: string) => text.split("\n\n").slice(1, -1); // between the greeting and the sign-off

export interface Check { label: string; ok: boolean }

/** Every rule an email must meet. `ok` for all of them is the bar for shipping a template change. */
export function checkEmail(kind: SpecKind, r: Rendered, c: Ctx = SAMPLE, fee = 12000): Check[] {
  const out: Check[] = [];
  const want = expectedSubject(kind, c, fee);
  if (want) out.push({ label: `Subject is exactly “${want}”`, ok: r.subject === want });
  else out.push({ label: "Subject starts with [ROSTER] or the invite IDs with errors", ok: /^\[[^\]]+\] Roster file rejected — nothing was sent to creators$/.test(r.subject) });
  if (CREATOR_KINDS.includes(kind)) out.push({ label: "Subject starts with the invite ID", ok: r.subject.startsWith(`${id(c)} `) });
  for (const p of requiredPhrases(kind, c, fee)) out.push({ label: `Contains “${p.length > 70 ? p.slice(0, 67) + "…" : p}”`, ok: r.text.includes(p) });
  const bad = FORBIDDEN[kind];
  if (bad) out.push({ label: bad[0], ok: !bad[1].test(r.text) });
  if (CREATOR_KINDS.includes(kind)) {
    const amounts = [...r.text.matchAll(/₹([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, "")));
    out.push({ label: `No fee above the approved maximum (${inr(c.max_fee)})`, ok: amounts.every((n) => n <= c.max_fee) });
    out.push({ label: "No exclamation marks", ok: !/!/.test(r.text) });
    out.push({ label: "No em dashes in the body", ok: !/—/.test(r.text) });
    out.push({ label: "No filler phrases", ok: !FILLER.test(r.text) });
    const body = bodyOf(r.text);
    out.push({ label: "Reads like a short note: one or two paragraphs, 60 words or fewer", ok: body.length >= 1 && body.length <= 2 && body.join(" ").split(/\s+/).filter(Boolean).length <= 60 });
    out.push({ label: "Plain prose: no bullets, no label lists", ok: !/^\s*([-*•]|\w[\w ]{0,20}:\s)/m.test(body.join("\n")) });
    out.push({ label: "Greets by first name and signs off as the team", ok: r.text.startsWith(`Hi ${firstName(c.name)},\n\n`) && r.text.endsWith("\n\nBest,\nGlowleaf Partnerships") });
    out.push({ label: "HTML version carries the same name and amounts", ok: r.html.includes(firstName(c.name)) && [...r.text.matchAll(/₹[\d,]+/g)].every((m) => r.html.includes(m[0])) });
  }
  if (kind === "SUMMARY") out.push({ label: "Text body is exactly the summary lines, nothing else", ok: r.text === SAMPLE_SUMMARY.join("\n") });
  return out;
}
