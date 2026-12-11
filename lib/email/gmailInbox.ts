import { q } from "../db";
import { connection, listBounces, listInbound } from "../google";
import { matchInvitation, storeUnmatched } from "../engine/match";
import { handleReply } from "../engine/process";
import { setState } from "../state";

export interface PollResult { polled: boolean; handled: number; unmatched: number; bounced: number; error?: string }
const none: PollResult = { polled: false, handled: 0, unmatched: 0, bounced: 0 };

/** Marks our own sent emails as bounced when Gmail returns a delivery-failure notice for that recipient. Stores no mail content. */
async function markBounces(recipients: string[]): Promise<number> {
  let marked = 0;
  for (const m of await listBounces(recipients)) {
    const text = m.body.toLowerCase();
    let hit = 0;
    for (const addr of recipients.filter((a) => text.includes(a))) {
      const rows = await q<{ id: string; campaign_id: string | null; invitation_id: string | null }>(
        `update emails set status='bounced', error=$2 where lower(to_email)=$1 and status='sent' and mode='gmail' and created_at > now() - interval '2 days'
         returning id, campaign_id, invitation_id`,
        [addr, `Bounced: ${m.body.replace(/\s+/g, " ").slice(0, 200)}`],
      );
      for (const r of rows) {
        await q("insert into events(campaign_id,invitation_id,type,detail) values ($1,$2,'EMAIL_BOUNCED',$3)", [r.campaign_id, r.invitation_id, JSON.stringify({ to: addr, email_id: r.id })]);
        hit++;
      }
    }
    // marker so the same notice is never processed twice; no content is kept
    await q("insert into messages(source,provider_id,ignored_reason,handled) values ('gmail',$1,$2,true) on conflict (provider_id) do nothing", [`gmail:${m.id}`, hit ? "bounce" : "bounce_unmatched"]);
    marked += hit;
  }
  return marked;
}

/**
 * Reads Gmail for (a) replies from the creators we wrote to and (b) delivery-failure notices for addresses we sent to,
 * at most once per 20 s. It never searches or fetches any other mail.
 */
export async function pollInbox(): Promise<PollResult> {
  if (!(await connection())) return none;
  const creators = (await q<{ email: string }>(
    `select distinct lower(cr.email) as email from creators cr join campaigns c on c.id=cr.campaign_id
     where c.status<>'REJECTED' and c.created_at > now() - interval '7 days'`)).map((r) => r.email);
  const recipients = (await q<{ email: string }>(
    `select distinct lower(to_email) as email from emails where mode='gmail' and status='sent' and created_at > now() - interval '2 days' limit 100`)).map((r) => r.email);
  if (!creators.length && !recipients.length) return none;
  const claim = await q("update oauth_tokens set last_poll_at=now() where provider='google' and (last_poll_at is null or last_poll_at < now() - interval '20 seconds') returning provider");
  if (!claim.length) return none;

  const res: PollResult = { polled: true, handled: 0, unmatched: 0, bounced: 0 };
  try {
    for (const m of creators.length ? await listInbound(creators) : []) {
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
  try { res.bounced = recipients.length ? await markBounces(recipients) : 0; }
  catch (e) { console.error("bounce check failed", e); res.error ??= e instanceof Error ? e.message : String(e); }
  // Remember whether reading Gmail worked, so Readiness can say so instead of only "last checked N min ago".
  await setState("gmail_poll", { ok: !res.error, error: res.error ?? null }).catch((e) => console.error("could not record poll health", e));
  return res;
}
