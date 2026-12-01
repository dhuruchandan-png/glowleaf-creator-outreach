import { retryFailed } from "@/lib/email/retry";
import { json, withErrors } from "@/lib/http";
import { loadCampaign } from "../route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
// Re-sends this campaign's failed emails (last 24 h). Each is claimed atomically first, so a double click cannot send twice.
export const POST = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  await loadCampaign(id);
  return json({ ok: true, ...(await retryFailed({ campaignId: id })) });
});
export { OPTIONS } from "@/lib/http";
