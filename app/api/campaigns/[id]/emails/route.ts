import { q } from "@/lib/db";
import { json, withErrors } from "@/lib/http";
import { loadCampaign } from "../route";

export const dynamic = "force-dynamic";
export const GET = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  await loadCampaign(id);
  const emails = await q(
    `select e.id, e.kind, e.to_email as "to", e.delivered_to, e.subject, e.text_body as body, e.status, e.mode, e.error, e.created_at, e.invitation_id, i.invite_id
     from emails e left join invitations i on i.id=e.invitation_id where e.campaign_id=$1 order by e.created_at, e.id`, [id]);
  return json({ ok: true, emails });
});
export { OPTIONS } from "@/lib/http";
