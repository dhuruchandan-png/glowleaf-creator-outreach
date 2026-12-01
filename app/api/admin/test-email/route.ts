import { z } from "zod";
import { cfg } from "@/lib/config";
import { sendEmail } from "@/lib/email/send";
import { renderSample, SPEC_KINDS, type SpecKind } from "@/lib/email/spec";
import { connection } from "@/lib/google";
import { HttpError, json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const Body = z.object({ kind: z.enum(SPEC_KINDS as [SpecKind, ...SpecKind[]]).default("INVITE") });

/**
 * Admin only. Sends one sample email to the connected Gmail mailbox itself (never to anyone else), to prove the connector
 * can send. Needs the admin key, so the public site cannot be used to send mail to arbitrary people.
 */
export const POST = withErrors(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, { ok: false, error: "Admin key required" });
  if (cfg().emailMode !== "gmail") throw new HttpError(409, { ok: false, error: `Email mode is "${cfg().emailMode}", not gmail` });
  const conn = await connection();
  if (!conn) throw new HttpError(409, { ok: false, error: "Gmail is not connected" });
  const { kind } = Body.parse(await req.json().catch(() => ({})));
  const rendered = renderSample(kind);
  const sent = await sendEmail({ campaign_id: null, invitation_id: null, kind: "TEST" as never, to: conn.email, rendered: { ...rendered, subject: `[TEST] ${rendered.subject}` } });
  return json({ ok: sent.status === "sent", status: sent.status, to: conn.email, subject: `[TEST] ${rendered.subject}`, error: sent.error ?? null }, sent.status === "sent" ? 200 : 502);
});
export { OPTIONS } from "@/lib/http";
