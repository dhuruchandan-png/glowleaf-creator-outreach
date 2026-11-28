import { cfg } from "@/lib/config";
import { json, withErrors } from "@/lib/http";
import { dbKind } from "@/lib/db";

export const dynamic = "force-dynamic";
export const GET = withErrors(async () => {
  const c = cfg();
  return json({ ok: true, commit: c.commit, email_mode: c.emailMode, ai: c.hasGemini ? "gemini" : "fallback", db: dbKind() });
});
export { OPTIONS } from "@/lib/http";
