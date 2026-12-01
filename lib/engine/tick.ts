import { cfg } from "../config";
import { pollInbox } from "../email/gmailInbox";
import { q } from "../db";
import { renderSummary } from "../email/templates";
import { sendEmail } from "../email/send";
import { retryFailed } from "../email/retry";
import { setState } from "../state";
import { FINAL } from "../types";
import { dispatch } from "./outbound";
import { invitationsOf, logEvent, saveState, stateOf, summaryLine, type InvRow } from "./repo";

export interface TickResult { ok: true; reminders: number; no_response: number; summaries: number; retried?: number; inbound?: { handled: number; unmatched: number; bounced: number; error?: string } }
const mins = (a: Date, b: Date) => (a.getTime() - b.getTime()) / 60000;

/** Idempotent and safe to run in parallel: every transition is an optimistic-locked update. */
export async function runTick(now = new Date(), campaignId?: string): Promise<TickResult> {
  const c = cfg();
  const res: TickResult = { ok: true, reminders: 0, no_response: 0, summaries: 0 };
  if (c.emailMode === "gmail") {
    const p = await pollInbox();
    if (p.polled) res.inbound = { handled: p.handled, unmatched: p.unmatched, bounced: p.bounced, error: p.error };
  }
  // Self-heal sends that failed (token hiccup, 429, brief outage). A failure here must never stop the state machine.
  try { const r = await retryFailed({ campaignId, auto: true }); if (r.retried) res.retried = r.retried; }
  catch (e) { console.error("auto retry failed", e); }
  if (!campaignId) await setState("last_tick").catch((e) => console.error("could not record tick", e));
  const camps = await q<{ id: string; deadline_at: Date | null }>(
    `select id, deadline_at from campaigns where status='ACTIVE' ${campaignId ? "and id=$1" : ""}`,
    campaignId ? [campaignId] : [],
  );
  for (const camp of camps) {
    let invs = await invitationsOf(camp.id);
    const pastDeadline = camp.deadline_at && now >= camp.deadline_at;
    for (const inv of invs) {
      if (inv.status !== "AWAITING_REPLY") continue;
      const s = stateOf(inv);
      const since = inv.awaiting_since ?? now;
      const noResp = async (reason: string) => {
        if (await saveState(inv.id, inv.version, { ...s, status: "NO_RESPONSE", final_reason: reason })) {
          await logEvent(camp.id, inv.id, "TIMER", "AWAITING_REPLY", "NO_RESPONSE", { rule: "T", reason });
          res.no_response++;
        }
      };
      if (pastDeadline) { await noResp("campaign_deadline"); continue; }
      if (s.do_not_contact) continue;
      if (!s.reminder_used && mins(now, since) >= c.reminderMin) {
        const next = { ...s, reminder_used: true, awaiting_since: now };
        if (await saveState(inv.id, inv.version, next)) {
          await logEvent(camp.id, inv.id, "TIMER", "AWAITING_REPLY", "AWAITING_REPLY", { rule: "T", reason: "reminder" });
          await dispatch(inv, next, [{ kind: "REMINDER", to: "creator" }]);
          res.reminders++;
        }
      } else if (s.reminder_used && mins(now, since) >= c.noResponseMin) {
        await noResp("no_reply_after_reminder");
      }
    }
    invs = await invitationsOf(camp.id);
    if (invs.length && invs.every((i) => FINAL.includes(i.status))) {
      if (await sendSummaries(camp.id, invs, now)) res.summaries++;
    }
  }
  return res;
}

async function sendSummaries(campaignId: string, invs: InvRow[], now: Date): Promise<boolean> {
  const all = invs.map(summaryLine).join("\n");
  // Atomic claim: only one tick wins, so the summary goes out exactly once.
  const claimed = await q(
    "update campaigns set summary_sent_at=$2, status='COMPLETE', completed_at=$2, summary_text=$3 where id=$1 and summary_sent_at is null returning id",
    [campaignId, now, all],
  );
  if (!claimed.length) return false;
  const managers = [...new Set(invs.map((i) => i.manager_email))];
  let ok = 0;
  for (const m of managers) {
    const lines = invs.filter((i) => i.manager_email === m).map(summaryLine);
    const sent = await sendEmail({ campaign_id: campaignId, invitation_id: null, kind: "SUMMARY", to: m, rendered: renderSummary(lines) });
    if (sent.status !== "failed") ok++;
  }
  if (!ok) {
    // Nothing got out: reopen so a later tick retries instead of losing the summary.
    await q("update campaigns set summary_sent_at=null, status='ACTIVE', completed_at=null where id=$1", [campaignId]);
    return false;
  }
  await logEvent(campaignId, null, "SUMMARY_SENT", null, "COMPLETE", { managers });
  return true;
}

/** Demo control: shift timers back so the next step fires now, then tick. */
export async function advance(campaignId: string, now = new Date()) {
  const c = cfg();
  for (const inv of await invitationsOf(campaignId)) {
    if (inv.status !== "AWAITING_REPLY" || inv.do_not_contact) continue;
    const need = inv.reminder_used ? c.noResponseMin : c.reminderMin;
    const since = new Date(now.getTime() - need * 60000 - 1000);
    await q("update invitations set awaiting_since=$2, version=version+1 where id=$1 and status='AWAITING_REPLY'", [inv.id, since]);
  }
  return runTick(now, campaignId);
}
