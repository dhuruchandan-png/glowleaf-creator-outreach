import { q } from "../db";
import { listInbound, connection } from "../google";
import { matchInvitation, storeUnmatched } from "../engine/match";
import { handleReply } from "../engine/process";

export interface PollResult { polled: boolean; handled: number; unmatched: number; error?: string }

/** Reads new Gmail replies and runs each through the same engine as simulated replies. At most once per 20 s. */
export async function pollInbox(): Promise<PollResult> {
  if (!(await connection())) return { polled: false, handled: 0, unmatched: 0 };
  // Search only for the creators we actually wrote to (last 7 days, real campaigns). No creators, no inbox access.
  const creators = (await q<{ email: string }>(
    `select distinct lower(cr.email) as email from creators cr join campaigns c on c.id=cr.campaign_id
     where c.status<>'REJECTED' and c.created_at > now() - interval '7 days'`)).map((r) => r.email);
  if (!creators.length) return { polled: false, handled: 0, unmatched: 0 };
  const claim = await q("update oauth_tokens set last_poll_at=now() where provider='google' and (last_poll_at is null or last_poll_at < now() - interval '20 seconds') returning provider");
  if (!claim.length) return { polled: false, handled: 0, unmatched: 0 };
  const res: PollResult = { polled: true, handled: 0, unmatched: 0 };
  try {
    for (const m of await listInbound(creators)) {
      const pid = `gmail:${m.id}`;
      const hit = await matchInvitation({ subject: m.subject, from: m.from });
      // Only the creator the invitation was sent to may answer it: anything else is stored as unmatched, never acted on.
      const ok = hit.id && (await q("select 1 from invitations i join creators cr on cr.id=i.creator_ref where i.id=$1 and lower(cr.email)=$2", [hit.id, m.from])).length;
      if (!ok) { await storeUnmatched(m.body, m.from, m.subject, "gmail", pid); res.unmatched++; continue; }
      try { await handleReply({ invitationId: hit.id!, body: m.body, from: m.from, subject: m.subject, source: "gmail", providerId: pid }); res.handled++; }
      catch (e) { console.error("gmail reply failed", pid, e); res.error = e instanceof Error ? e.message : String(e); }
    }
  } catch (e) {
    console.error("gmail poll failed", e);
    res.error = e instanceof Error ? e.message : String(e);
  }
  return res;
}
