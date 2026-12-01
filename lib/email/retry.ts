import { cfg } from "../config";
import { q } from "../db";
import { replyToFor, sendEmail } from "./send";
import { esc } from "./templates";
import type { EmailKind } from "../types";

const CREATOR_KINDS = ["INVITE", "CONFIRM", "COUNTER_MAX", "POLITE_NO", "CLARIFY", "REMINDER", "HOLDING"];
export const MAX_AUTO_ATTEMPTS = 3;

interface Failed { id: string; campaign_id: string | null; invitation_id: string | null; kind: EmailKind; to_email: string; subject: string; text_body: string; html_body: string | null; attempts: number }
export interface RetryResult { retried: number; sent: number; failed: number }

/**
 * Re-sends emails that failed in the last 24 h through the current transport. Safe to run often: each failed row is claimed
 * atomically (failed -> retried) before sending, so nothing is sent twice, and the do-not-contact guard still applies inside sendEmail.
 * Automatic runs give up after MAX_AUTO_ATTEMPTS; a manual run (a person pressing Retry) always tries again.
 */
export async function retryFailed(o: { campaignId?: string; auto?: boolean } = {}): Promise<RetryResult> {
  const res: RetryResult = { retried: 0, sent: 0, failed: 0 };
  if (cfg().emailMode === "log") return res;
  const where = ["status='failed'", "created_at > now() - interval '24 hours'"];
  const params: unknown[] = [];
  if (o.campaignId) { params.push(o.campaignId); where.push(`campaign_id=$${params.length}`); }
  if (o.auto) { where.push(`attempts < ${MAX_AUTO_ATTEMPTS}`, "created_at < now() - interval '60 seconds'"); }
  const rows = await q<Failed>(`select id,campaign_id,invitation_id,kind,to_email,subject,text_body,html_body,attempts from emails where ${where.join(" and ")} order by created_at limit 50`, params);
  for (const e of rows) {
    const claim = await q("update emails set status='retried' where id=$1 and status='failed' returning id", [e.id]);
    if (!claim.length) continue;
    res.retried++;
    try {
      const s = await sendEmail({
        campaign_id: e.campaign_id, invitation_id: e.invitation_id, kind: e.kind, to: e.to_email,
        replyTo: e.invitation_id && CREATOR_KINDS.includes(e.kind) ? replyToFor(e.invitation_id) : undefined,
        rendered: { subject: e.subject, text: e.text_body, html: e.html_body ?? `<div style="white-space:pre-wrap;font-family:sans-serif">${esc(e.text_body)}</div>` },
        attempts: e.attempts + 1, retryOf: e.id,
      });
      if (s.status === "failed") res.failed++; else res.sent++;
    } catch (err) {
      console.error("retry crashed", e.id, err);
      await q("update emails set status='failed', error=$2 where id=$1", [e.id, `retry crashed: ${err instanceof Error ? err.message : String(err)}`]);
      res.failed++;
    }
  }
  return res;
}
