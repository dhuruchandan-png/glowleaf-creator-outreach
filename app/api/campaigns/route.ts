import { q } from "@/lib/db";
import { json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const GET = withErrors(async () => {
  const rows = await q(
    `select c.id, c.created_at, c.file_name, c.status, c.deadline_at, c.summary_sent_at, jsonb_array_length(c.errors) as error_count,
       (select count(*)::int from invitations i where i.campaign_id=c.id) as invitations
     from campaigns c order by c.created_at desc limit 25`,
  );
  return json({ ok: true, campaigns: rows });
});
export { OPTIONS } from "@/lib/http";
