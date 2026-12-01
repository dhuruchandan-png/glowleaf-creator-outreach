import { describe, expect, it } from "vitest";
import { classifyReply } from "../lib/engine/classify";
import { decide } from "../lib/engine/decide";
import { makeTrials, runTrial, TRIAL_KINDS, type Step } from "../lib/trials";

// Offline step: the rule-based reader (no model) followed by the real guards and the real state machine.
const step: Step = async (reply, state, roster) => {
  const cls = await classifyReply(reply, {
    invite_id: "INV-T", current_offer: state.current_offer, standard_fee: roster.standard_fee, max_fee: roster.max_fee,
    max_offer_used: state.max_offer_used, deliverables: roster.deliverables, post_deadline: "2026-12-15",
  }, null);
  const d = decide(state, roster, cls.guarded, new Date());
  return { guarded: cls.guarded, rule: d.event.rule, state: d.next, emails: d.emails };
};

const TRIALS = 640;
describe(`${TRIALS} negotiation trials`, () => {
  it("covers every kind of conversation", () => {
    const t = makeTrials(TRIALS);
    expect(t.length).toBeGreaterThanOrEqual(500);
    expect(new Set(t.map((x) => x.kind)).size).toBe(TRIAL_KINDS.length);
  });
  it("is deterministic", () => { expect(makeTrials(50)).toEqual(makeTrials(50)); });

  it("every trial reaches the expected outcome and keeps every invariant", async () => {
    const results = await Promise.all(makeTrials(TRIALS).map((t) => runTrial(t, step)));
    const bad = results.filter((r) => r.failures.length);
    expect(bad.slice(0, 10).map((r) => `#${r.trial.n} ${r.trial.kind} ${JSON.stringify(r.trial.replies)} -> ${r.failures.join("; ")}`)).toEqual([]);
    expect(results.filter((r) => r.final.agreed_fee !== null && r.final.agreed_fee > r.trial.roster.max_fee)).toHaveLength(0);
  });
});
