import { q } from "@/lib/db";
import { json, withErrors } from "@/lib/http";
import { loadCampaign } from "../route";

export const dynamic = "force-dynamic";
export const GET = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  await loadCampaign(id);
  return json({ ok: true, events: await q("select id, invitation_id, type, from_status, to_status, detail, created_at from events where campaign_id=$1 order by created_at, id", [id]) });
});
export { OPTIONS } from "@/lib/http";
