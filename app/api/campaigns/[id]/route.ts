import { q } from "@/lib/db";
import { invitationsOf, summaryLine } from "@/lib/engine/repo";
import { present } from "@/lib/engine/process";
import { runTick } from "@/lib/engine/tick";
import { HttpError, json, withErrors } from "@/lib/http";
import { FINAL } from "@/lib/types";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadCampaign(id: string) {
  if (!UUID.test(id)) throw new HttpError(404, { ok: false, error: "Campaign not found" });
  await runTick(new Date(), id); // lazy tick, scoped to this campaign
  const c = (await q("select * from campaigns where id=$1", [id]))[0];
  if (!c) throw new HttpError(404, { ok: false, error: "Campaign not found" });
  return c;
}

export const GET = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const campaign = await loadCampaign(id);
  const invs = await invitationsOf(id);
  const counts: Record<string, number> = {};
  for (const i of invs) counts[i.status] = (counts[i.status] ?? 0) + 1;
  return json({
    ok: true,
    campaign,
    invitations: invs.map(present),
    counts,
    summary_lines: invs.map(summaryLine),
    complete: invs.length > 0 && invs.every((i) => FINAL.includes(i.status)),
  });
});
export { OPTIONS } from "@/lib/http";
