import { q } from "@/lib/db";
import { json, withErrors } from "@/lib/http";
import { loadCampaign } from "../route";

export const dynamic = "force-dynamic";
export const GET = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  await loadCampaign(id);
  const messages = await q(
    `select m.id, m.invitation_id, m.source, m.from_email, m.subject, m.body, m.received_at, m.handled, m.ignored_reason,
       c.source as class_source, c.raw, c.intent, c.fee, c.fee_quote, c.extra_requests, c.opt_out, c.guard_notes
     from messages m left join classifications c on c.message_id=m.id where m.campaign_id=$1 order by m.received_at, m.id`, [id]);
  return json({ ok: true, messages });
});
export { OPTIONS } from "@/lib/http";
