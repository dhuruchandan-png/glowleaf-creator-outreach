import { cfg } from "@/lib/config";
import { emailHealth, friendlyEmailError } from "@/lib/emailHealth";
import { json, withErrors } from "@/lib/http";
import { dbKind } from "@/lib/db";

export const dynamic = "force-dynamic";
export const GET = withErrors(async () => {
  const c = cfg();
  // `ok` means the app is up. `email` says whether the last real send worked, so a dead mail connection is visible here too.
  const h = c.emailMode === "gmail" ? await emailHealth() : null;
  return json({
    ok: true, commit: c.commit, email_mode: c.emailMode, ai: c.hasGemini ? "gemini" : "fallback", db: dbKind(),
    ...(h ? { email: { ok: h.ok, message: h.ok ? null : friendlyEmailError(h.error), at: h.at } } : {}),
  });
});
export { OPTIONS } from "@/lib/http";
