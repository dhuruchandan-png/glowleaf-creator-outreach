import { q } from "@/lib/db";
import { cfg } from "@/lib/config";
import { dbKind } from "@/lib/db";
import { json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const GET = withErrors(async () => {
  const c = cfg();
  const [camp, inv, fee, mail, speed, recent, per] = await Promise.all([
    q(`select status, count(*)::int n from campaigns group by status`),
    q(`select status, count(*)::int n from invitations group by status`),
    q(`select count(*) filter (where i.status='CONFIRMED')::int confirmed,
              coalesce(sum(i.agreed_fee) filter (where i.status='CONFIRMED'),0)::int total,
              count(*) filter (where i.agreed_fee > cr.max_fee)::int over_max,
              coalesce(sum(cr.max_fee - i.agreed_fee) filter (where i.status='CONFIRMED'),0)::int headroom
       from invitations i join creators cr on cr.id = i.creator_ref`),
    q(`select kind, count(*)::int n from emails group by kind`),
    q(`select coalesce(avg(extract(epoch from (summary_sent_at - created_at))/60),0)::float avg_min, count(summary_sent_at)::int n from campaigns`),
    q(`select e.type, e.detail->>'rule' rule, e.from_status, e.to_status, e.created_at, i.invite_id
       from events e left join invitations i on i.id = e.invitation_id order by e.created_at desc limit 12`),
    q(`select c.id, c.file_name, c.status, count(i.id)::int total,
         count(*) filter (where i.status='CONFIRMED')::int confirmed, count(*) filter (where i.status='DECLINED')::int declined,
         count(*) filter (where i.status='NO_RESPONSE')::int no_response, count(*) filter (where i.status='ESCALATED')::int escalated,
         count(*) filter (where i.status='AWAITING_REPLY')::int awaiting
       from campaigns c left join invitations i on i.campaign_id = c.id where c.status <> 'REJECTED' group by c.id order by c.created_at desc limit 8`),
  ]);
  const by = (rows: { status?: string; kind?: string; n: number }[], k: "status" | "kind") => Object.fromEntries(rows.map((r) => [r[k] as string, r.n]));
  return json({
    ok: true,
    campaigns: by(camp as never, "status"), invitations: by(inv as never, "status"), emails: by(mail as never, "kind"),
    fees: fee[0], summary_minutes: speed[0], recent, per_campaign: per,
    config: { reminder_min: c.reminderMin, no_response_min: c.noResponseMin, deadline_min: c.deadlineMin, email_mode: c.emailMode, ai: c.hasGemini ? "gemini" : "rules", db: dbKind(), commit: c.commit },
  });
});
export { OPTIONS } from "@/lib/http";
