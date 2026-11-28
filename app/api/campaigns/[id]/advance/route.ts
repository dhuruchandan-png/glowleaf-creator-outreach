import { advance } from "@/lib/engine/tick";
import { json, withErrors } from "@/lib/http";
import { loadCampaign } from "../route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const POST = withErrors(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  await loadCampaign(id);
  return json(await advance(id));
});
export { OPTIONS } from "@/lib/http";
