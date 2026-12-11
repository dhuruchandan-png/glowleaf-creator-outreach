import { Resend } from "resend";
import { gmailSend } from "../google";
import { noteSend } from "../emailHealth";
import { cfg } from "../config";
import { q } from "../db";
import type { EmailKind } from "../types";
import type { Rendered } from "./templates";

export interface Outgoing {
  campaign_id: string | null;
  invitation_id: string | null;
  kind: EmailKind;
  to: string;
  rendered: Rendered;
  replyTo?: string;
  attempts?: number;
  retryOf?: string;
}
export interface Sent { id: string; status: "sent" | "failed" | "logged" | "redirected" | "blocked"; subject: string; error?: string }

const CREATOR_KINDS: EmailKind[] = ["INVITE", "CONFIRM", "COUNTER_MAX", "POLITE_NO", "CLARIFY", "REMINDER", "HOLDING"];
let resend: Resend | null = null;
const client = () => (resend ??= new Resend(process.env.RESEND_API_KEY));
let last = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function pace() {
  const wait = last + 600 - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
}

export const replyToFor = (invitationId: string) => `reply+${invitationId}@${cfg().inboundDomain}`;

async function record(o: Outgoing, mode: string, status: string, deliveredTo: string, providerId?: string | null, error?: string | null, text?: string) {
  const rows = await q<{ id: string }>(
    `insert into emails(campaign_id,invitation_id,kind,to_email,delivered_to,subject,text_body,mode,status,provider_id,error,attempts,retry_of,html_body)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
    [o.campaign_id, o.invitation_id, o.kind, o.to, deliveredTo, o.rendered.subject, text ?? o.rendered.text, mode, status, providerId ?? null, error ?? null, o.attempts ?? 1, o.retryOf ?? null, o.rendered.html],
  );
  return rows[0].id;
}

/** Final guard: no creator email for opted-out or NO_RESPONSE invitations, whatever the caller did. */
async function blocked(o: Outgoing): Promise<boolean> {
  if (!CREATOR_KINDS.includes(o.kind) || !o.invitation_id) return false;
  const r = await q<{ do_not_contact: boolean; status: string }>("select do_not_contact,status from invitations where id=$1", [o.invitation_id]);
  return !!r[0] && (r[0].do_not_contact || r[0].status === "NO_RESPONSE");
}

function payload(o: Outgoing, mode: string) {
  const c = cfg();
  const redirect = mode === "redirect";
  return {
    from: c.from,
    to: [redirect ? c.redirectTo : o.to],
    subject: o.rendered.subject,
    text: redirect ? `[Originally to: ${o.to}]\n${o.rendered.text}` : o.rendered.text,
    html: redirect ? `<p>[Originally to: ${o.to}]</p>${o.rendered.html}` : o.rendered.html,
    ...(o.replyTo ? { replyTo: o.replyTo } : {}),
  };
}

async function guardOrNull(o: Outgoing): Promise<Sent | null> {
  // The brief wants exactly one summary per campaign and manager, whichever path (the tick or a retry) gets there first.
  if (o.kind === "SUMMARY" && o.campaign_id) {
    const done = await q("select 1 from emails where campaign_id=$1 and kind='SUMMARY' and lower(to_email)=lower($2) and status in ('sent','logged','redirected') limit 1", [o.campaign_id, o.to]);
    if (done.length) return { id: await record(o, "blocked", "blocked", o.to, null, "DUPLICATE_SUMMARY"), status: "blocked", subject: o.rendered.subject, error: "DUPLICATE_SUMMARY" };
  }
  if (!(await blocked(o))) return null;
  const id = await record(o, "blocked", "blocked", o.to, null, "BLOCKED_DNC");
  await q("insert into events(campaign_id,invitation_id,type,detail) values ($1,$2,'BLOCKED_DNC',$3)", [o.campaign_id, o.invitation_id, JSON.stringify({ kind: o.kind, subject: o.rendered.subject })]);
  return { id, status: "blocked", subject: o.rendered.subject, error: "BLOCKED_DNC" };
}

async function sendOneLive(p: ReturnType<typeof payload>): Promise<{ id?: string; error?: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    await pace();
    try {
      const { data, error } = await client().emails.send(p);
      if (!error) return { id: data?.id };
      const code = Number((error as { statusCode?: number }).statusCode ?? 0);
      if (attempt === 0 && (code === 429 || code >= 500)) { await sleep(1000); continue; }
      return { error: error.message };
    } catch (e) {
      if (attempt === 1) return { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return { error: "send failed" };
}

export async function sendEmail(o: Outgoing): Promise<Sent> {
  const b = await guardOrNull(o);
  if (b) return b;
  const mode = cfg().emailMode;
  const p = payload(o, mode);
  const deliveredTo = p.to[0];
  if (mode === "log") {
    return { id: await record(o, mode, "logged", deliveredTo), status: "logged", subject: o.rendered.subject };
  }
  if (mode === "gmail") {
    // Protect the mailbox: stay under Gmail's daily sending limit instead of getting the account throttled.
    const used = Number((await q<{ n: string }>("select count(*) n from emails where mode='gmail' and status='sent' and created_at > now() - interval '24 hours'"))[0].n);
    if (used >= cfg().gmailDailyCap) {
      const msg = `DAILY_CAP_REACHED: ${used} emails sent in 24 h (cap ${cfg().gmailDailyCap}). Retry later.`;
      console.error("gmail send blocked", msg);
      await noteSend(false, msg);
      return { id: await record(o, mode, "failed", o.to, null, msg, o.rendered.text), status: "failed", subject: o.rendered.subject, error: msg };
    }
    await pace();
    let err: string | undefined; let id: string | undefined;
    try { const g = await gmailSend({ to: o.to, subject: o.rendered.subject, text: o.rendered.text, html: o.rendered.html, fromName: cfg().from.match(/^([^<]+)</)?.[1]?.trim() }); id = g.id; }
    catch (e) { err = e instanceof Error ? e.message : String(e); console.error("gmail send failed", o.kind, err); }
    await noteSend(!err, err);
    return { id: await record(o, mode, err ? "failed" : "sent", o.to, id, err ? (err === "GMAIL_NOT_CONNECTED" ? "Gmail is not connected. Connect it in Settings." : err) : null, o.rendered.text), status: err ? "failed" : "sent", subject: o.rendered.subject, error: err };
  }
  const r = await sendOneLive(p);
  const status = r.error ? "failed" : mode === "redirect" ? "redirected" : "sent";
  if (r.error) console.error("email send failed", o.kind, r.error);
  return { id: await record(o, mode, status, deliveredTo, r.id, r.error, p.text), status, subject: o.rendered.subject, error: r.error };
}

/** Invite blast: one batch call per 100 emails in live/redirect mode. Failures never throw. */
export async function sendBatch(list: Outgoing[]): Promise<Sent[]> {
  const mode = cfg().emailMode;
  const out: Sent[] = [];
  if (mode === "log" || mode === "gmail") {
    for (const o of list) out.push(await sendEmail(o));
    return out;
  }
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const ok: Outgoing[] = [];
    for (const o of chunk) {
      const b = await guardOrNull(o);
      if (b) out.push(b); else ok.push(o);
    }
    if (!ok.length) continue;
    const payloads = ok.map((o) => payload(o, mode));
    let ids: (string | undefined)[] = [];
    let error: string | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      await pace();
      try {
        const res = await client().batch.send(payloads);
        if (res.error) {
          const code = Number((res.error as { statusCode?: number }).statusCode ?? 0);
          error = res.error.message;
          if (attempt === 0 && (code === 429 || code >= 500)) { await sleep(1000); continue; }
        } else {
          error = undefined;
          ids = (res.data?.data ?? []).map((d) => d.id);
        }
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
        if (attempt === 0) continue;
      }
      break;
    }
    if (error) console.error("batch send failed", error);
    for (let k = 0; k < ok.length; k++) {
      const status = error ? "failed" : mode === "redirect" ? "redirected" : "sent";
      out.push({ id: await record(ok[k], mode, status, payloads[k].to[0], ids[k], error, payloads[k].text), status, subject: ok[k].rendered.subject, error });
    }
  }
  return out;
}
