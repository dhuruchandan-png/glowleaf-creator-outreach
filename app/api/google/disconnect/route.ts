import { disconnect } from "@/lib/google";
import { HttpError, json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const POST = withErrors(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, { ok: false, error: "Admin key required" });
  await disconnect();
  return json({ ok: true });
});
export { OPTIONS } from "@/lib/http";
