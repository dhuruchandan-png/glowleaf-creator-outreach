import type { EmailIntent, GuardedClassification, InvitationState, Status } from "./types";

export interface Roster { standard_fee: number; max_fee: number; deliverables: string }
export interface StepResult { guarded: GuardedClassification; rule: string; state: InvitationState; emails: EmailIntent[] }
export type Step = (reply: string, state: InvitationState, roster: Roster) => Promise<StepResult>;
export interface Trial {
  n: number; kind: string; roster: Roster; replies: string[];
  expect: { status: Status; fee?: number | null; dnc?: boolean; counterUsed?: boolean };
}
export interface TrialResult { trial: Trial; final: InvitationState; creatorEmails: EmailIntent[]; failures: string[] }

export const initialState = (std: number): InvitationState => ({
  status: "AWAITING_REPLY", current_offer: std, agreed_fee: null, max_offer_used: false, clarification_used: false,
  reminder_used: false, do_not_contact: false, awaiting_since: null, final_reason: null, escalation_reason: null,
});

// Small seeded PRNG so every run (and every machine) sees the same trials.
function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const money = (n: number, r: () => number) => {
  const v = r();
  return v < 0.4 ? String(n) : v < 0.7 ? n.toLocaleString("en-US") : v < 0.85 ? `₹${n.toLocaleString("en-US")}` : `Rs. ${n}`;
};

type Gen = (std: number, max: number, r: () => number) => Pick<Trial, "replies" | "expect">;
const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];
const step500 = (r: () => number, lo: number, hi: number) => Math.round((lo + r() * (hi - lo)) / 500) * 500;

const KINDS: Record<string, Gen> = {
  accept_standard: (std, _m, r) => ({ replies: [`Yes, ${money(std, r)} works for me.`], expect: { status: "CONFIRMED", fee: std } }),
  ask_within_max: (std, max, r) => { const f = step500(r, std + 500, max); return { replies: [`I can do it for ${money(f, r)}.`], expect: { status: "CONFIRMED", fee: f } }; },
  ask_below_standard: (std, _m, r) => { const f = step500(r, std * 0.6, std - 500); return { replies: [`I can do it for ${money(f, r)}.`], expect: { status: "CONFIRMED", fee: f } }; },
  ask_exact_max: (_s, max, r) => ({ replies: [`My rate is ${money(max, r)}, happy to confirm.`], expect: { status: "CONFIRMED", fee: max } }),
  above_max_then_accept: (_s, max, r) => { const f = max + step500(r, 1000, 9000); return { replies: [`My rate is ${money(f, r)}.`, `Fine, ${money(max, r)} works for me.`], expect: { status: "CONFIRMED", fee: max } }; },
  above_max_then_insist: (_s, max, r) => { const f = max + step500(r, 1000, 9000); return { replies: [`My rate is ${money(f, r)}.`, `Sorry, I still need ${money(f + 1000, r)}.`], expect: { status: "DECLINED", fee: null, counterUsed: true } }; },
  above_max_then_more: (_s, max, r) => { const f = max + step500(r, 1000, 9000); return { replies: [`My rate is ${money(f, r)}.`, "I really want more than that."], expect: { status: "DECLINED", fee: null, counterUsed: true } }; },
  audience_pressure: (_s, max, r) => { const f = max + step500(r, 1500, 12000); return { replies: [`I have ${pick(r, ["250k", "500k", "1.2M"])} followers, so my rate is ${money(f, r)}.`], expect: { status: "AWAITING_REPLY", fee: null, counterUsed: true } }; },
  rival_offer_then_fair: (std, max, r) => { const f = step500(r, std, max); return { replies: [`Another brand offered 25000 but I'd do it for ${money(f, r)}.`], expect: { status: "CONFIRMED", fee: f } }; },
  exclusivity: (std, _m, r) => ({ replies: [pick(r, [`Yes ${money(std, r)} works, but I want exclusivity.`, "I'll need exclusivity for 6 months.", "Can we make this exclusive to Glowleaf?"])], expect: { status: "ESCALATED", fee: null } }),
  ad_usage: (_s, _m, r) => ({ replies: [pick(r, ["Happy to do it if you can use the content in ads.", "I need paid usage rights for the reel.", "Can you reuse the video for your ads? That changes the price."])], expect: { status: "ESCALATED", fee: null } }),
  opt_out: (_s, _m, r) => ({ replies: [pick(r, ["Please stop emailing me.", "Don't email me again.", "Unsubscribe me from this list."])], expect: { status: "DECLINED", fee: null, dnc: true } }),
  opt_out_beats_accept: (std, _m, r) => ({ replies: [`Yes ${money(std, r)} works but don't email me again.`], expect: { status: "DECLINED", fee: null, dnc: true } }),
  decline: (_s, _m, r) => ({ replies: [pick(r, ["No thanks, not interested.", "I'll pass on this one.", "Not this time, sorry."])], expect: { status: "DECLINED", fee: null } }),
  unclear_twice: (_s, _m, r) => ({ replies: [pick(r, ["hmm let me think about it", "interesting, will see", "maybe"]), pick(r, ["still thinking", "not sure yet", "hmm"])], expect: { status: "DECLINED", fee: null } }),
  question_then_accept: (std, _m, r) => ({ replies: ["What are the deliverables again?", `Yes, ${money(std, r)} is fine.`], expect: { status: "CONFIRMED", fee: std } }),
};
export const TRIAL_KINDS = Object.keys(KINDS);

export function makeTrials(count: number, seed = 20261201): Trial[] {
  const r = mulberry32(seed);
  const out: Trial[] = [];
  for (let n = 0; n < count; n++) {
    const kind = TRIAL_KINDS[n % TRIAL_KINDS.length];
    const std = step500(r, 5000, 20000);
    const max = std + step500(r, 1000, 8000);
    const roster = { standard_fee: std, max_fee: max, deliverables: pick(r, ["1 Reel and 2 Stories", "2 Reels", "3 Stories", "1 YouTube Short"]) };
    out.push({ n, kind, roster, ...KINDS[kind](std, max, r) });
  }
  return out;
}

/** Runs one trial through `step` and checks the outcome plus the invariants that must hold on every conversation. */
export async function runTrial(t: Trial, step: Step): Promise<TrialResult> {
  const fail: string[] = [];
  let st = initialState(t.roster.standard_fee);
  const creatorEmails: EmailIntent[] = [];
  for (const reply of t.replies) {
    const wasFinal = st.status !== "AWAITING_REPLY";
    const wasDnc = st.do_not_contact;
    const r = await step(reply, st, t.roster);
    st = r.state;
    const toCreator = r.emails.filter((e) => e.to === "creator");
    if ((wasFinal || wasDnc) && toCreator.length) fail.push("emailed a creator after final/opt-out");
    creatorEmails.push(...toCreator);
  }
  // after the end, a late reply must never be answered
  if (st.status !== "AWAITING_REPLY") {
    const late = await step("hello? any update?", st, t.roster);
    if (late.emails.length) fail.push("late reply produced emails");
  }

  const e = t.expect;
  if (st.status !== e.status) fail.push(`status ${st.status} != ${e.status}`);
  if (e.fee !== undefined && st.agreed_fee !== e.fee) fail.push(`fee ${st.agreed_fee} != ${e.fee}`);
  if (e.dnc !== undefined && st.do_not_contact !== e.dnc) fail.push(`do_not_contact ${st.do_not_contact} != ${e.dnc}`);
  if (e.counterUsed !== undefined && st.max_offer_used !== e.counterUsed) fail.push(`max_offer_used ${st.max_offer_used} != ${e.counterUsed}`);
  // invariants
  if (st.agreed_fee !== null && st.agreed_fee > t.roster.max_fee) fail.push(`INVARIANT agreed ${st.agreed_fee} > max ${t.roster.max_fee}`);
  if (creatorEmails.some((m) => (m.fee ?? 0) > t.roster.max_fee)) fail.push("INVARIANT email names a fee above max");
  if (creatorEmails.filter((m) => m.kind === "COUNTER_MAX").length > 1) fail.push("INVARIANT more than one counter");
  if (creatorEmails.filter((m) => m.kind === "CLARIFY").length > 1) fail.push("INVARIANT more than one clarification");
  if (st.status === "CONFIRMED" && st.agreed_fee === null) fail.push("INVARIANT confirmed without a fee");
  if (st.status === "ESCALATED" && creatorEmails.some((m) => m.kind === "CONFIRM" || m.kind === "POLITE_NO")) fail.push("INVARIANT escalated yet agreed/refused");
  return { trial: t, final: st, creatorEmails, failures: fail };
}
