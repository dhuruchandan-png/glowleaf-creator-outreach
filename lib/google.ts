import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { q } from "./db";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const GM = "https://gmail.googleapis.com/gmail/v1/users/me";
export const SCOPES = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"];

export const hasGoogleClient = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const secret = () => process.env.CRON_SECRET || process.env.GOOGLE_CLIENT_SECRET || "dev";
export const redirectUri = (origin: string) => `${(process.env.NEXT_PUBLIC_APP_URL || origin).replace(/\/$/, "")}/api/google/callback`;

// Signed, 10-minute state so the callback can only complete a flow this server started.
export function makeState(): string {
  const ts = String(Date.now());
  return `${ts}.${createHmac("sha256", secret()).update(ts).digest("hex")}`;
}
export function checkState(s: string | null): boolean {
  const [ts, sig] = (s ?? "").split(".");
  if (!ts || !sig || Date.now() - Number(ts) > 10 * 60_000) return false;
  const want = createHmac("sha256", secret()).update(ts).digest("hex");
  return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}
export function authUrl(origin: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(origin), response_type: "code",
    scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", state: makeState(),
  });
  return `${AUTH}?${p}`;
}

interface TokenRow { email: string; refresh_token: string; access_token: string | null; expires_at: Date | null }
export const connection = async () => (await q<TokenRow>("select email, refresh_token, access_token, expires_at from oauth_tokens where provider='google'"))[0] ?? null;

async function tokenCall(body: Record<string, string>) {
  const res = await fetch(TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }), signal: AbortSignal.timeout(15000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google token error: ${j.error_description || j.error || res.status}`);
  return j as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
}

export async function completeConnect(code: string, origin: string): Promise<string> {
  const t = await tokenCall({ code, grant_type: "authorization_code", redirect_uri: redirectUri(origin) });
  const missing = SCOPES.filter((x) => !(t.scope ?? "").split(" ").includes(x));
  if (missing.length) throw new Error(`Google did not grant: ${missing.map((m) => m.split("/").pop()).join(", ")}. On the consent screen tick BOTH Gmail permissions, then connect again.`);
  if (!t.refresh_token) throw new Error("Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and connect again.");
  const prof = await fetch(`${GM}/profile`, { headers: { authorization: `Bearer ${t.access_token}` }, signal: AbortSignal.timeout(15000) });
  const pj = await prof.json().catch(() => ({}));
  if (!prof.ok || !pj.emailAddress) throw new Error(/has not been used|is disabled/i.test(pj.error?.message ?? "") ? `The Gmail API is not enabled in your Google Cloud project. Enable it at https://console.cloud.google.com/apis/library/gmail.googleapis.com and try again.` : `Could not read the Gmail profile: ${pj.error?.message || prof.status}`);
  await q(
    `insert into oauth_tokens(provider,email,refresh_token,access_token,expires_at,scopes) values ('google',$1,$2,$3,now() + ($4 || ' seconds')::interval,$5)
     on conflict (provider) do update set email=$1, refresh_token=$2, access_token=$3, expires_at=now() + ($4 || ' seconds')::interval, scopes=$5, connected_at=now(), last_poll_at=null`,
    [pj.emailAddress, t.refresh_token, t.access_token, String(t.expires_in), SCOPES.join(" ")],
  );
  // A fresh token ends the outage: drop the old failure records so the banner and Readiness stop blaming the dead token.
  await q("delete from system_state where key in ('email_health','gmail_poll')");
  return pj.emailAddress as string;
}
export const disconnect = () => q("delete from oauth_tokens where provider='google'");

export async function accessToken(): Promise<{ token: string; email: string }> {
  const c = await connection();
  if (!c) throw new Error("GMAIL_NOT_CONNECTED");
  if (c.access_token && c.expires_at && c.expires_at.getTime() > Date.now() + 60_000) return { token: c.access_token, email: c.email };
  const t = await tokenCall({ grant_type: "refresh_token", refresh_token: c.refresh_token });
  await q("update oauth_tokens set access_token=$1, expires_at=now() + ($2 || ' seconds')::interval where provider='google'", [t.access_token, String(t.expires_in)]);
  return { token: t.access_token, email: c.email };
}

async function gm(path: string, init: RequestInit = {}) {
  for (let attempt = 0; ; attempt++) {
    const { token } = await accessToken();
    const res = await fetch(`${GM}${path}`, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}`, "content-type": "application/json" }, signal: AbortSignal.timeout(20000) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) return j;
    if (attempt === 0 && (res.status === 429 || res.status >= 500)) { await new Promise((r) => setTimeout(r, 1000)); continue; }
    throw new Error(`Gmail ${res.status}: ${j.error?.message || "request failed"}`);
  }
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const wrap76 = (s: string) => s.replace(/(.{76})/g, "$1\r\n");
export function buildMime(o: { from: string; to: string; subject: string; text: string; html: string }): string {
  const boundary = "glow_" + randomBytes(8).toString("hex");
  const subject = /^[\x20-\x7e]*$/.test(o.subject) ? o.subject : `=?UTF-8?B?${b64(o.subject)}?=`;
  const part = (type: string, body: string) => `--${boundary}\r\nContent-Type: ${type}; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64(body))}\r\n`;
  return [`From: ${o.from}`, `To: ${o.to}`, `Subject: ${subject}`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${boundary}"`, "", part("text/plain", o.text) + part("text/html", o.html) + `--${boundary}--`, ""].join("\r\n");
}
const b64url = (s: string) => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function gmailSend(o: { to: string; subject: string; text: string; html: string; fromName?: string }): Promise<{ id: string; from: string }> {
  const { email } = await accessToken();
  const from = o.fromName ? `${o.fromName.replace(/["\r\n]/g, "")} <${email}>` : email;
  const r = await gm("/messages/send", { method: "POST", body: JSON.stringify({ raw: b64url(buildMime({ from, to: o.to, subject: o.subject, text: o.text, html: o.html })) }) });
  return { id: r.id as string, from: email };
}

export interface InboundMail { id: string; from: string; subject: string; body: string }
interface Part { mimeType?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] }
const decode = (d?: string) => (d ? Buffer.from(d.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8") : "");
function bodyOf(p: Part, type: string): string {
  if (p.mimeType === type && p.body?.data) return decode(p.body.data);
  for (const c of p.parts ?? []) { const b = bodyOf(c, type); if (b) return b; }
  return "";
}
export function parseGmailMessage(id: string, m: { payload?: Part }): InboundMail {
  const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
  const from = h("from");
  const html = bodyOf(m.payload ?? {}, "text/html");
  return {
    id, subject: h("subject"), from: (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase(),
    body: bodyOf(m.payload ?? {}, "text/plain") || html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(),
  };
}
/** Only mail FROM the given creator addresses is ever searched or fetched; the rest of the mailbox is never read. */
export async function listInbound(from: string[]): Promise<InboundMail[]> {
  if (!from.length) return [];
  const addrs = from.filter((a) => /^[^\s()"]+@[^\s()"]+$/.test(a)).slice(0, 100);
  if (!addrs.length) return [];
  const list = await gm(`/messages?${new URLSearchParams({ q: `in:inbox newer_than:7d (${addrs.map((a) => `from:${a}`).join(" OR ")})`, maxResults: "40" })}`);
  const out: InboundMail[] = [];
  for (const { id } of (list.messages ?? []) as { id: string }[]) {
    if ((await q("select 1 from messages where provider_id=$1", [`gmail:${id}`])).length) continue; // already handled
    out.push(parseGmailMessage(id, await gm(`/messages/${id}?format=full`)));
  }
  return out;
}

/** Delivery-failure notices that mention one of the addresses we sent to. Other mail is never searched. */
export async function listBounces(recipients: string[]): Promise<InboundMail[]> {
  const addrs = recipients.filter((a) => /^[^\s()"]+@[^\s()"]+$/.test(a)).slice(0, 100);
  if (!addrs.length) return [];
  const list = await gm(`/messages?${new URLSearchParams({ q: `in:inbox newer_than:2d from:(mailer-daemon OR postmaster) (${addrs.join(" OR ")})`, maxResults: "20" })}`);
  const out: InboundMail[] = [];
  for (const { id } of (list.messages ?? []) as { id: string }[]) {
    if ((await q("select 1 from messages where provider_id=$1", [`gmail:${id}`])).length) continue;
    out.push(parseGmailMessage(id, await gm(`/messages/${id}?format=full`)));
  }
  return out;
}
