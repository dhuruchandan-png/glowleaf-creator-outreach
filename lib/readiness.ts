import { cfg } from "./config";
import { q, dbKind } from "./db";
import { classifyReply } from "./engine/classify";
import { accessToken, connection, hasGoogleClient, SCOPES } from "./google";
import { getState } from "./state";

export type Status = "pass" | "warn" | "fail" | "info";
export interface Item { id: string; group: "connector" | "brief" | "deliverable"; label: string; status: Status; detail: string }

const ago = (d: Date | string) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "just now" : m < 90 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};
const n = async (sql: string, params: unknown[] = []) => Number((await q<{ n: string }>(sql, params))[0]?.n ?? 0);

async function safe(group: Item["group"], id: string, label: string, fn: () => Promise<Omit<Item, "id" | "group" | "label">>): Promise<Item> {
  try { return { id, group, label, ...(await fn()) }; }
  catch (e) {
    console.error(`readiness check ${id} crashed`, e);
    return { id, group, label, status: "fail", detail: e instanceof Error ? e.message : String(e) };
  }
}

const CREATOR_KINDS = "'INVITE','CONFIRM','COUNTER_MAX','POLITE_NO','CLARIFY','REMINDER','HOLDING'";
const SENT = "'sent','logged','redirected'";
const violations = (count: number, ok: string, bad: (c: number) => string): Omit<Item, "id" | "group" | "label"> =>
  count === 0 ? { status: "pass", detail: ok } : { status: "fail", detail: bad(count) };

/** Live health of every connector and an audit of stored data against the brief's hard rules. */
export async function runReadiness(opts: { probeAi?: boolean } = {}): Promise<Item[]> {
  const c = cfg();
  const items: Item[] = [];
  const add = async (...a: Parameters<typeof safe>) => { items.push(await safe(...a)); };

  // ---- connectors ----
  await add("connector", "db", "Database", async () => {
    await q("select 1");
    const ok = await n(`select count(*) n from information_schema.columns where table_name='emails' and column_name='attempts'`)
      && await n(`select count(*) n from information_schema.tables where table_name in ('oauth_tokens','system_state')`) === 2;
    return ok ? { status: "pass", detail: `${dbKind()} reachable, schema up to date` } : { status: "fail", detail: "Reachable, but the latest migrations (002, 003) are not applied. Run npm run migrate." };
  });

  await add("connector", "email", "Email sending", async () => {
    if (c.emailMode === "log") return { status: "fail", detail: "Mode is log: emails are only recorded, nothing is delivered. Set EMAIL_MODE=gmail and connect Gmail." };
    if (c.emailMode !== "gmail") return { status: c.hasResend ? "warn" : "fail", detail: `Mode ${c.emailMode} via Resend. Without a verified domain Resend only delivers to the account owner.` };
    if (!hasGoogleClient()) return { status: "fail", detail: "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set." };
    const conn = await connection();
    if (!conn) return { status: "fail", detail: "Gmail is not connected. Connect it in Settings." };
    try { await accessToken(); } catch (e) { return { status: "fail", detail: `Connected as ${conn.email}, but the token no longer works (${e instanceof Error ? e.message : e}). Reconnect in Settings.` }; }
    const scopes = (await q<{ scopes: string | null }>("select scopes from oauth_tokens where provider='google'"))[0]?.scopes ?? "";
    const missing = SCOPES.filter((s) => !scopes.split(" ").includes(s));
    if (missing.length) return { status: "fail", detail: `Missing Gmail permission: ${missing.map((s) => s.split("/").pop()).join(", ")}. Reconnect and tick both.` };
    const used = await n("select count(*) n from emails where mode='gmail' and status='sent' and created_at > now() - interval '24 hours'");
    return { status: used >= c.gmailDailyCap * 0.8 ? "warn" : "pass", detail: `Sending as ${conn.email}. ${used} of ${c.gmailDailyCap} daily sends used.` };
  });

  await add("connector", "replies", "Reading creator replies", async () => {
    if (c.emailMode !== "gmail") return { status: "info", detail: "Replies come from the inbound webhook (Resend) or the simulator." };
    const row = (await q<{ last_poll_at: Date | null }>("select last_poll_at from oauth_tokens where provider='google'"))[0];
    if (!row) return { status: "fail", detail: "Gmail is not connected, so replies cannot be read." };
    // "Checked a minute ago" is no comfort if every check fails: report the outcome of the last check too.
    const last = (await getState("gmail_poll"))?.value as { ok?: boolean; error?: string | null } | undefined;
    if (last && last.ok === false) return { status: "fail", detail: `The last inbox check failed: ${last.error ?? "unknown error"}. Replies are not being read.` };
    const active =await n("select count(*) n from campaigns where status='ACTIVE'");
    if (!row.last_poll_at) return { status: active ? "warn" : "info", detail: active ? "Not polled yet. It runs on the next scheduler tick or when a campaign page is open." : "No active campaign yet. The inbox is only read while a campaign is running." };
    const stale = Date.now() - new Date(row.last_poll_at).getTime() > 30 * 60000;
    return { status: stale && active ? "warn" : "pass", detail: `Last inbox check ${ago(row.last_poll_at)}. Only mail from the creators we wrote to is read.` };
  });

  await add("connector", "ai", "Reply reader (Gemini)", async () => {
    if (!c.hasGemini) return { status: "warn", detail: "No GEMINI_API_KEY. The rule-based fallback reads replies instead." };
    if (!opts.probeAi) return { status: "pass", detail: `Key set, model ${c.geminiModel}. Use “Test Gemini” for a live call.` };
    const r = await classifyReply("Yes, 10000 works for me.", { invite_id: "INV-PROBE", current_offer: 10000, standard_fee: 10000, max_fee: 14000, max_offer_used: false, deliverables: "1 Reel", post_deadline: "2026-12-15" });
    return r.source === "llm" && r.guarded.fee === 10000
      ? { status: "pass", detail: `Live call worked (${c.geminiModel}): intent ${r.guarded.intent}, fee ${r.guarded.fee}.` }
      : { status: "fail", detail: `Gemini did not answer, the rule fallback was used. ${r.notes.join("; ")}` };
  });

  await add("connector", "scheduler", "Scheduler", async () => {
    const s = await getState("last_tick");
    if (!s) return { status: "warn", detail: "No scheduled tick recorded yet. The GitHub Actions job pings every 5 minutes." };
    const mins = (Date.now() - new Date(s.updated_at).getTime()) / 60000;
    return { status: mins < 15 ? "pass" : mins < 90 ? "warn" : "fail", detail: `Last scheduled tick ${ago(s.updated_at)}. Pages also tick lazily when opened.` };
  });

  await add("connector", "outbox", "Delivery of sent emails", async () => {
    const failed = await n("select count(*) n from emails where status='failed' and created_at > now() - interval '24 hours'");
    const bounced = await n("select count(*) n from emails where status='bounced' and created_at > now() - interval '48 hours'");
    if (failed) return { status: "warn", detail: `${failed} failed in the last 24 h. They are retried automatically 3 times; open the campaign and press Retry for the rest.` };
    if (bounced) return { status: "warn", detail: `${bounced} bounced (bad address). The invitation will end as NO_RESPONSE.` };
    return { status: "pass", detail: "No failed or bounced emails in the last 24 h." };
  });

  // ---- the brief's hard rules, audited on real data ----
  await add("brief", "subjects", "Every subject follows the brief", async () => violations(
    await n(`select count(*) n from emails where kind <> 'TEST' and not (
        (kind in (${CREATOR_KINDS}) and subject ~ '^\\[[^\\]]+\\] ')
        or (kind='ESCALATION' and subject ~ '^ESCALATION \\[[^\\]]+\\]$')
        or (kind='SUMMARY' and subject = 'Creator outreach summary')
        or (kind='FILE_ERROR' and subject ~ '^\\[[^\\]]+\\] Roster file rejected — nothing was sent to creators$'))`),
    "Creator emails start with [INV-xxx]; escalations, summaries and file errors use their fixed subjects.", (x) => `${x} email(s) break the subject rules.`));

  await add("brief", "max", "No deal above the approved maximum", async () => violations(
    await n(`select count(*) n from invitations i join creators cr on cr.id=i.creator_ref where i.agreed_fee is not null and (i.agreed_fee > cr.max_fee or (i.status='CONFIRMED' and i.agreed_fee <= 0))`)
      + await n(`select count(*) n from invitations where status='CONFIRMED' and agreed_fee is null`),
    "Every confirmed fee is at or below max_fee.", (x) => `${x} confirmed deal(s) are above max_fee or have no fee.`));

  await add("brief", "rejected", "Rejected files sent nothing to creators", async () => violations(
    await n(`select count(*) n from emails e join campaigns c on c.id=e.campaign_id where c.status='REJECTED' and e.kind <> 'FILE_ERROR'`),
    "Only the file-error email to the manager exists for rejected rosters.", (x) => `${x} email(s) went out for a rejected file.`));

  await add("brief", "optout", "Nobody emailed after opting out or going silent", async () => violations(
    await n(`select count(*) n from emails e join invitations i on i.id=e.invitation_id
      where e.kind in (${CREATOR_KINDS}) and e.status in (${SENT}) and e.created_at > (select min(t) from (
        select m.received_at t from messages m join classifications cl on cl.message_id=m.id where m.invitation_id=i.id and cl.opt_out
        union all select ev.created_at from events ev where ev.invitation_id=i.id and ev.type='REPLY_IGNORED' and ev.detail->>'opt_out'='true'
        union all select ev.created_at from events ev where ev.invitation_id=i.id and ev.to_status='NO_RESPONSE') x)`),
    "No creator email was sent after an opt-out or NO_RESPONSE.", (x) => `${x} email(s) went to a creator after opt-out / NO_RESPONSE.`));

  await add("brief", "escalated", "Escalations neither agreed nor refused", async () => violations(
    await n(`select count(*) n from emails e join invitations i on i.id=e.invitation_id where i.status='ESCALATED' and e.kind in ('CONFIRM','POLITE_NO')`),
    "Escalated invitations only got the neutral holding note.", (x) => `${x} escalated invitation(s) were sent a yes or a no.`));

  await add("brief", "summary", "One summary per manager, exact format, delivered", async () => {
    const dup = await n(`select count(*) n from (select 1 from emails where kind='SUMMARY' and status in (${SENT}) group by campaign_id, to_email having count(*) > 1) x`);
    const missing = await n(`select count(*) n from campaigns c where c.status='COMPLETE' and not exists (select 1 from emails e where e.campaign_id=c.id and e.kind='SUMMARY' and e.status in (${SENT}))`);
    const texts = await q<{ summary_text: string | null }>("select summary_text from campaigns where status='COMPLETE' order by created_at desc limit 200");
    const line = /^[^|\n]+ \| (CONFIRMED|DECLINED|NO_RESPONSE|ESCALATED) \| (\d+|-)$/;
    const badFormat = texts.filter((t) => !t.summary_text || !t.summary_text.split("\n").every((l) => line.test(l))).length;
    const total = dup + missing + badFormat;
    return total === 0 ? { status: "pass", detail: "Each completed campaign has exactly one delivered summary in the exact line format." }
      : { status: "fail", detail: `${dup} duplicate, ${missing} not delivered, ${badFormat} malformed.` };
  });

  // ---- deliverables ----
  await add("deliverable", "sha", "Live deploy shows the commit SHA", async () =>
    c.commit === "dev" ? { status: "warn", detail: "Running locally (no VERCEL_GIT_COMMIT_SHA)." } : { status: "pass", detail: `Footer and /api/health show ${c.commit}.` });

  await add("deliverable", "repo", "Public GitHub repository", async () => {
    const owner = process.env.VERCEL_GIT_REPO_OWNER, slug = process.env.VERCEL_GIT_REPO_SLUG;
    if (!owner || !slug) return { status: "info", detail: "Repository name unknown here (set outside Vercel)." };
    const r = await fetch(`https://api.github.com/repos/${owner}/${slug}`, { signal: AbortSignal.timeout(6000), headers: { accept: "application/vnd.github+json" } });
    if (r.status === 404) return { status: "fail", detail: `${owner}/${slug} is not publicly visible (private or missing).` };
    if (!r.ok) return { status: "warn", detail: `GitHub answered ${r.status}; could not confirm.` };
    const j = await r.json();
    return j.private === false ? { status: "pass", detail: `github.com/${owner}/${slug} is public.` } : { status: "fail", detail: `${owner}/${slug} is private.` };
  });

  return items;
}
