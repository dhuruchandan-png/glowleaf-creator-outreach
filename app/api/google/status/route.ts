import { connection, hasGoogleClient } from "@/lib/google";
import { q } from "@/lib/db";
import { cfg } from "@/lib/config";
import { json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const GET = withErrors(async () => {
  const c = await connection();
  const last = (await q<{ last_poll_at: Date | null }>("select last_poll_at from oauth_tokens where provider='google'"))[0];
  return json({ ok: true, client_configured: hasGoogleClient(), connected: !!c, email: c?.email ?? null, mode: cfg().emailMode, last_poll_at: last?.last_poll_at ?? null });
});
export { OPTIONS } from "@/lib/http";
