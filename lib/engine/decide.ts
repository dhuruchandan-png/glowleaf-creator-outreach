import type { EmailIntent, EventRecord, GuardedClassification, InvitationState } from "../types";

export interface Roster { standard_fee: number; max_fee: number; deliverables: string }
export interface Decision { next: InvitationState; emails: EmailIntent[]; event: EventRecord }

const REQUEST_PHRASE = {
  exclusivity: "exclusivity",
  ad_usage: "using the content in ads",
  other_terms: "the additional terms you mentioned",
} as const;

/** Pure state machine. The model never sets a number or writes an email. */
export function decide(inv: InvitationState, roster: Roster, c: GuardedClassification, now: Date): Decision {
  const from = inv.status;
  const done = (rule: string, next: InvitationState, emails: EmailIntent[], detail: Record<string, unknown> = {}): Decision => ({
    next,
    emails,
    event: { type: "DECISION", rule, from, to: next.status, detail: { intent: c.intent, fee: c.fee, ...detail } },
  });
  const opt_out = c.opt_out || c.intent === "OPT_OUT";

  // Already final (6.3): never reply; an opt-out still sticks.
  if (inv.status !== "AWAITING_REPLY") {
    const next = { ...inv, do_not_contact: inv.do_not_contact || opt_out };
    return done("R_FINAL", next, [], { ignored: "invitation_final", opt_out });
  }

  // R1
  if (opt_out) return done("R1", { ...inv, status: "DECLINED", do_not_contact: true, final_reason: "opted_out" }, []);

  // R2
  if (c.extra_requests.length) {
    const request = REQUEST_PHRASE[c.extra_requests[0]];
    const next: InvitationState = { ...inv, status: "ESCALATED", final_reason: "escalated", escalation_reason: c.extra_request_quote || c.extra_requests.join(", ") };
    return done("R2", next, [
      { kind: "HOLDING", to: "creator", request },
      { kind: "ESCALATION", to: "manager", request: c.extra_requests.join(", "), quote: c.extra_request_quote },
    ], { extra_requests: c.extra_requests });
  }

  // R3
  if (c.intent === "DECLINE") return done("R3", { ...inv, status: "DECLINED", final_reason: "creator_declined" }, []);

  // A fee only counts when the creator committed to it.
  const fee = (c.intent === "ACCEPT" || c.intent === "COUNTER") && c.fee !== null && c.fee > 0 ? c.fee : null;

  const confirm = (rule: string, agreed: number): Decision => {
    if (agreed > roster.max_fee) {
      // Hard invariant: never confirm above max_fee.
      const next: InvitationState = { ...inv, status: "ESCALATED", final_reason: "invariant_blocked", escalation_reason: `Attempted fee ${agreed} is above max ${roster.max_fee}` };
      const d = done(rule, next, [
        { kind: "HOLDING", to: "creator", request: "the fee" },
        { kind: "ESCALATION", to: "manager", request: "fee", quote: next.escalation_reason },
      ], { blocked: true });
      d.event.type = "INVARIANT_BLOCKED";
      return d;
    }
    return done(rule, { ...inv, status: "CONFIRMED", agreed_fee: agreed, final_reason: "agreed" }, [{ kind: "CONFIRM", to: "creator", fee: agreed }]);
  };

  // R4
  if ((c.intent === "ACCEPT" && fee === null) || (fee !== null && fee === inv.current_offer)) return confirm("R4", inv.current_offer);
  // R5
  if (fee !== null && fee <= roster.max_fee) return confirm("R5", fee);
  // R6
  if (fee !== null && !inv.max_offer_used) {
    const next = { ...inv, current_offer: roster.max_fee, max_offer_used: true, awaiting_since: now };
    return done("R6", next, [{ kind: "COUNTER_MAX", to: "creator", fee: roster.max_fee }], { asked: fee });
  }
  // R7
  if (fee !== null) return done("R7", { ...inv, status: "DECLINED", final_reason: "above_max_after_counter" }, [{ kind: "POLITE_NO", to: "creator", fee: roster.max_fee }], { asked: fee });
  // R8
  if (c.intent === "WANTS_MORE" && inv.max_offer_used) {
    return done("R8", { ...inv, status: "DECLINED", final_reason: "still_wants_more" }, [{ kind: "POLITE_NO", to: "creator", fee: roster.max_fee }]);
  }
  // R9 / R10: unclear, question, wants-more (max unused), or anything left over
  if (!inv.clarification_used) {
    return done("R9", { ...inv, clarification_used: true, awaiting_since: now }, [{ kind: "CLARIFY", to: "creator", fee: inv.current_offer }]);
  }
  return done("R10", { ...inv, status: "DECLINED", final_reason: "unclear_after_clarification" }, []);
}
