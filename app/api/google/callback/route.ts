import { checkState, completeConnect } from "@/lib/google";
import { withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const GET = withErrors(async (req: Request) => {
  const url = new URL(req.url);
  const to = (m: string) => Response.redirect(`${url.origin}/settings?gmail=${encodeURIComponent(m)}`, 302);
  if (url.searchParams.get("error")) return to(`error: ${url.searchParams.get("error")}`);
  if (!checkState(url.searchParams.get("state"))) return to("error: invalid or expired state, start again");
  const code = url.searchParams.get("code");
  if (!code) return to("error: no code returned");
  try { return to(`connected: ${await completeConnect(code, url.origin)}`); }
  catch (e) { console.error("gmail connect failed", e); return to(`error: ${e instanceof Error ? e.message : "failed"}`); }
});
