import { z } from "zod";
import { classifyReply } from "@/lib/engine/classify";
import { decide } from "@/lib/engine/decide";
import { initialState } from "@/lib/trials";
import { json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const Body = z.object({
  reply: z.string().trim().min(1).max(4000),
  standard_fee: z.number().int().positive().max(10_000_000),
  max_fee: z.number().int().positive().max(10_000_000),
  deliverables: z.string().max(300).default("1 Reel and 2 Stories"),
  mode: z.enum(["ai", "rules"]).default("ai"),
  state: z.object({ max_offer_used: z.boolean(), clarification_used: z.boolean(), current_offer: z.number(), status: z.string(), do_not_contact: z.boolean() }).passthrough().optional(),
}).refine((b) => b.max_fee >= b.standard_fee, { message: "max_fee must be at least standard_fee", path: ["max_fee"] });

/** Stateless "what would the system do with this reply?" Nothing is stored and no email is sent. */
export const POST = withErrors(async (req: Request) => {
  const b = Body.parse(await req.json().catch(() => ({})));
  const roster = { standard_fee: b.standard_fee, max_fee: b.max_fee, deliverables: b.deliverables };
  const state = { ...initialState(b.standard_fee), ...(b.state ?? {}) } as ReturnType<typeof initialState>;
  const cls = await classifyReply(b.reply, {
    invite_id: "INV-DEMO", current_offer: state.current_offer, standard_fee: b.standard_fee, max_fee: b.max_fee,
    max_offer_used: state.max_offer_used, deliverables: b.deliverables, post_deadline: "2026-12-15",
  }, b.mode === "rules" ? null : undefined);
  const d = decide(state, roster, cls.guarded, new Date());
  return json({ ok: true, source: cls.source, raw: cls.raw, guarded: cls.guarded, notes: cls.notes, rule: d.event.rule, from: d.event.from, to: d.event.to, state: d.next, emails: d.emails });
});
export { OPTIONS } from "@/lib/http";
