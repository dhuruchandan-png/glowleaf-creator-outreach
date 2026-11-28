import { z } from "zod";
import { handleReply } from "@/lib/engine/process";
import { matchInvitation, storeUnmatched } from "@/lib/engine/match";
import { HttpError, json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({
  invite_id: z.string().trim().min(1),
  body: z.string().trim().min(1, "body is empty"),
  from_email: z.string().optional(),
  campaign_id: z.string().optional(),
  subject: z.string().optional(),
});

export const POST = withErrors(async (req: Request) => {
  let raw: unknown;
  try { raw = await req.json(); } catch { throw new HttpError(400, { ok: false, error: "Body must be JSON" }); }
  const b = Body.parse(raw);
  const m = await matchInvitation({ campaign_id: b.campaign_id, invite_id: b.invite_id, subject: b.subject, from: b.from_email });
  if (!m.id) {
    await storeUnmatched(b.body, b.from_email ?? null, b.subject ?? null, "simulated");
    throw new HttpError(404, { ok: false, error: `No active invitation ${b.invite_id}` });
  }
  const r = await handleReply({ invitationId: m.id, body: b.body, from: b.from_email, subject: b.subject, source: "simulated" });
  return json(r);
});
export { OPTIONS } from "@/lib/http";
