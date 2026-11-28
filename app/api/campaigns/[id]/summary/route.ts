import { invitationsOf, summaryLine } from "@/lib/engine/repo";
import { text, withErrors } from "@/lib/http";
import { loadCampaign } from "../route";

export const dynamic = "force-dynamic";
export const GET = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  await loadCampaign(id);
  return text((await invitationsOf(id)).map(summaryLine).join("\n"));
});
export { OPTIONS } from "@/lib/http";
