import { q } from "../db";

export interface MatchInput { to?: string[]; campaign_id?: string | null; invite_id?: string | null; subject?: string | null; from?: string | null }
const UUID = /reply\+([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})@/i;
const ORDER = "order by (c.status='ACTIVE') desc, c.created_at desc limit 1";

/** Returns invitations.id or null. Preference: exact reply address, campaign+invite, subject tag + sender, subject tag alone. */
export async function matchInvitation(m: MatchInput): Promise<{ id: string | null; invite_id: string | null }> {
  for (const addr of m.to ?? []) {
    const u = addr.match(UUID)?.[1];
    if (u) {
      const r = await q<{ id: string; invite_id: string }>("select id, invite_id from invitations where id=$1", [u.toLowerCase()]);
      if (r[0]) return r[0];
    }
  }
  const tag = m.invite_id?.trim() || m.subject?.match(/\[([^\]]+)\]/)?.[1]?.trim() || null;
  if (m.campaign_id && tag && /^[0-9a-f-]{36}$/i.test(m.campaign_id)) {
    const r = await q<{ id: string; invite_id: string }>("select id, invite_id from invitations where campaign_id=$1 and lower(invite_id)=lower($2)", [m.campaign_id, tag]);
    if (r[0]) return r[0];
  }
  if (tag && m.from) {
    const r = await q<{ id: string; invite_id: string }>(
      `select i.id, i.invite_id from invitations i join campaigns c on c.id=i.campaign_id join creators cr on cr.id=i.creator_ref
       where lower(i.invite_id)=lower($1) and lower(cr.email)=lower($2) and c.status<>'REJECTED' ${ORDER}`, [tag, m.from.toLowerCase()]);
    if (r[0]) return r[0];
  }
  if (tag) {
    const r = await q<{ id: string; invite_id: string }>(
      `select i.id, i.invite_id from invitations i join campaigns c on c.id=i.campaign_id
       where lower(i.invite_id)=lower($1) and c.status<>'REJECTED' ${ORDER}`, [tag]);
    if (r[0]) return r[0];
  }
  return { id: null, invite_id: tag };
}

export async function storeUnmatched(body: string, from: string | null, subject: string | null, source: "resend" | "simulated" | "gmail", providerId?: string | null) {
  await q(
    "insert into messages(source,provider_id,from_email,subject,body,ignored_reason,handled) values ($1,$2,$3,$4,$5,'unmatched',true) on conflict (provider_id) do nothing",
    [source, providerId ?? null, from, subject, body.slice(0, 20000)],
  );
}
