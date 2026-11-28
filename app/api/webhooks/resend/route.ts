import { Resend } from "resend";
import { handleReply } from "@/lib/engine/process";
import { matchInvitation, storeUnmatched } from "@/lib/engine/match";
import { HttpError, json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const addr = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim().toLowerCase();

export const POST = withErrors(async (req: Request) => {
  const payload = await req.text();
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const key = process.env.RESEND_API_KEY;
  if (!secret || !key) throw new HttpError(503, { ok: false, error: "Inbound email is not configured (RESEND_API_KEY / RESEND_WEBHOOK_SECRET)" });
  const resend = new Resend(key);
  let event: { type: string; data: { email_id?: string; from?: string; to?: string[]; subject?: string } };
  try {
    event = resend.webhooks.verify({
      payload,
      headers: { id: req.headers.get("svix-id") ?? "", timestamp: req.headers.get("svix-timestamp") ?? "", signature: req.headers.get("svix-signature") ?? "" },
      webhookSecret: secret,
    }) as unknown as typeof event;
  } catch {
    throw new HttpError(401, { ok: false, error: "Invalid webhook signature" });
  }
  if (event.type !== "email.received" || !event.data.email_id) return json({ ok: true, ignored: event.type });

  const emailId = event.data.email_id;
  // The webhook carries metadata only; the body comes from the Receiving API.
  const got = await resend.emails.receiving.get(emailId);
  if (got.error || !got.data) {
    console.error("receiving.get failed", got.error);
    throw new HttpError(502, { ok: false, error: "Could not fetch the inbound email body" });
  }
  const e = got.data;
  const body = e.text || (e.html ?? "").replace(/<[^>]+>/g, " ");
  const from = addr(e.from);
  const m = await matchInvitation({ to: [...(e.to ?? []), ...(e.received_for ?? [])], subject: e.subject, from });
  if (!m.id) {
    await storeUnmatched(body, from, e.subject, "resend", emailId);
    return json({ ok: false, error: `No active invitation ${m.invite_id ?? ""}`.trim() }, 404);
  }
  const r = await handleReply({ invitationId: m.id, body, from, subject: e.subject, source: "resend", providerId: emailId });
  return json(r);
});
export { OPTIONS } from "@/lib/http";
