import { runTick } from "@/lib/engine/tick";
import { HttpError, json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = withErrors(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const url = new URL(req.url);
    const ok = req.headers.get("authorization") === `Bearer ${secret}` || url.searchParams.get("key") === secret;
    if (!ok) throw new HttpError(401, { ok: false, error: "Unauthorized" });
  }
  return json(await runTick(new Date()));
});
export const GET = handler;
export const POST = handler;
export { OPTIONS } from "@/lib/http";
