import { accessToken, connection, hasGoogleClient } from "@/lib/google";
import { friendlyEmailError } from "@/lib/emailHealth";
import { q } from "@/lib/db";
import { cfg } from "@/lib/config";
import { json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const GET = withErrors(async () => {
  const c = await connection();
  const row = (await q<{ last_poll_at: Date | null; connected_at: Date | null }>("select last_poll_at, connected_at from oauth_tokens where provider='google'"))[0];
  // A stored token is not a working token: ask Google now, so "connected" never hides an expired or revoked one.
  let problem: string | null = null;
  if (c) {
    try { await accessToken(); }
    catch (e) { problem = friendlyEmailError(e instanceof Error ? e.message : String(e)); }
  }
  return json({ ok: true, client_configured: hasGoogleClient(), connected: !!c, email: c?.email ?? null, mode: cfg().emailMode, last_poll_at: row?.last_poll_at ?? null, connected_at: row?.connected_at ?? null, problem });
});
export { OPTIONS } from "@/lib/http";
