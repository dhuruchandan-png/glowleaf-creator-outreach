import { authUrl, hasGoogleClient } from "@/lib/google";
import { HttpError, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
// Admin-only: the key stops a stranger on the public site from attaching their own mailbox.
export const GET = withErrors(async (req: Request) => {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET;
  if (secret && url.searchParams.get("key") !== secret) throw new HttpError(401, { ok: false, error: "Admin key required" });
  if (!hasGoogleClient()) throw new HttpError(503, { ok: false, error: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set" });
  return Response.redirect(authUrl(url.origin), 302);
});
