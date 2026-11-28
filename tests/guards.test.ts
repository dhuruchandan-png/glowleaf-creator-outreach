import { describe, expect, it } from "vitest";
import { classifyReply, type ReplyContext } from "@/lib/engine/classify";
import { applyGuards, stripQuoted } from "@/lib/engine/guards";

const ctx: ReplyContext = { invite_id: "INV-001", current_offer: 10000, standard_fee: 10000, max_fee: 14000, max_offer_used: false, deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15" };
const llm = (o: object) => JSON.stringify({ intent: "UNCLEAR", fee: null, fee_quote: null, extra_requests: [], extra_request_quote: null, opt_out: false, ...o });

describe("AI guards (mock Gemini)", () => {
  it("a fee not in the text becomes UNCLEAR", async () => {
    const r = await classifyReply("I will think about it", ctx, async () => llm({ intent: "COUNTER", fee: 12000, fee_quote: "12000" }));
    expect(r.source).toBe("llm");
    expect(r.guarded.fee).toBeNull();
    expect(r.guarded.intent).toBe("UNCLEAR");
    expect(r.notes).toContain("fee_not_in_text");
  });
  it("a follower count is not a fee", async () => {
    const r = await classifyReply("I have 50k followers", ctx, async () => llm({ intent: "COUNTER", fee: 50000, fee_quote: "50k followers" }));
    expect(r.guarded.fee).toBeNull();
    expect(r.guarded.intent).toBe("UNCLEAR");
  });
  it("invalid JSON twice falls back without crashing", async () => {
    let calls = 0;
    const r = await classifyReply("Yes, happy to", ctx, async () => { calls++; return "not json"; });
    expect(calls).toBe(2);
    expect(r.source).toBe("fallback");
    expect(r.guarded.intent).toBe("ACCEPT");
  });
  it("a timeout or throw falls back", async () => {
    const r = await classifyReply("Not this time", ctx, async () => { throw new Error("gemini timeout"); });
    expect(r.source).toBe("fallback");
    expect(r.guarded.intent).toBe("DECLINE");
  });
  it("retries once then uses the llm", async () => {
    let calls = 0;
    const r = await classifyReply("I can do 12k", ctx, async () => (++calls === 1 ? "oops" : llm({ intent: "COUNTER", fee: 12000, fee_quote: "12k" })));
    expect(r.source).toBe("llm");
    expect(r.guarded.fee).toBe(12000);
  });
  it("opt-out and extra-terms nets override a missed label", async () => {
    const r = await classifyReply("Fine, but please stop emailing me. Also want paid ads rights.", ctx, async () => llm({ intent: "ACCEPT" }));
    expect(r.guarded.opt_out).toBe(true);
    expect(r.guarded.extra_requests).toContain("ad_usage");
  });
  it("terms already in the deliverables are not escalated", () => {
    const { c } = applyGuards({ intent: "ACCEPT", fee: null, fee_quote: null, extra_requests: ["ad_usage"], extra_request_quote: "usage rights", opt_out: false }, "Yes, including the usage rights", "1 Reel, includes 30-day usage rights");
    expect(c.extra_requests).toEqual([]);
  });
  it("several different fees without commitment is UNCLEAR", () => {
    const { c } = applyGuards({ intent: "COUNTER", fee: 12000, fee_quote: "12000", extra_requests: [], extra_request_quote: null, opt_out: false }, "Maybe 12000 or maybe 15000", "x");
    expect(c.intent).toBe("UNCLEAR");
  });
  it("strips quoted history", () => {
    expect(stripQuoted("Yes!\n\nOn Mon, 1 Dec 2026, Glowleaf <p@x.com> wrote:\n> Reply yes")).toBe("Yes!");
    expect(stripQuoted("Sure\n> old fee 99999")).toBe("Sure");
  });
});
