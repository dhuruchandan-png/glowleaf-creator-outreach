import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;
delete process.env.RESEND_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.VERCEL_GIT_REPO_OWNER;
process.env.EMAIL_MODE = "gmail";
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";

import { q } from "@/lib/db";
import { createFromFile } from "@/lib/engine/campaign";
import { runTick } from "@/lib/engine/tick";
import { pollInbox } from "@/lib/email/gmailInbox";
import { retryFailed } from "@/lib/email/retry";
import { sendEmail } from "@/lib/email/send";
import { runReadiness } from "@/lib/readiness";
import { SCOPES, completeConnect } from "@/lib/google";
import { FIXTURES } from "@/lib/fixtures";
import { emailHealth, friendlyEmailError } from "@/lib/emailHealth";
import { getState, setState } from "@/lib/state";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as statusGet } from "@/app/api/google/status/route";

const b64u = (s: string) => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
let failSend = false;
let refreshFails = false; // Google answers invalid_grant: the saved token is dead
let grantScopes = SCOPES.join(" "); // what Google says the user ticked on the consent screen
let sends = 0;
let bounces: Record<string, { from: string; subject: string; body: string }> = {};
const gmailMsg = (m: { from: string; subject: string; body: string }) => ({ payload: { headers: [{ name: "From", value: m.from }, { name: "Subject", value: m.subject }], mimeType: "text/plain", body: { data: b64u(m.body) } } });
const throttleOff = () => q("update oauth_tokens set last_poll_at = now() - interval '1 minute'");
const mail = (kind: string) => q<{ status: string; attempts: number; retry_of: string | null; to_email: string; error: string | null }>("select status, attempts, retry_of, to_email, error from emails where kind=$1 order by created_at, id", [kind]);

const realFetch = globalThis.fetch;
beforeAll(async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes("oauth2.googleapis.com/token")) {
      if (String(init?.body).includes("authorization_code")) return ok({ access_token: "tok2", refresh_token: "rt2", expires_in: 3600, scope: grantScopes });
      if (refreshFails) return new Response(JSON.stringify({ error: "invalid_grant", error_description: "Token has been expired or revoked." }), { status: 400 });
      return ok({ access_token: "tok", expires_in: 3600 });
    }
    if (u.endsWith("/profile")) return ok({ emailAddress: "new@gmail.test" });
    if (u.endsWith("/messages/send")) {
      if (failSend) return new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 403 });
      sends++; void init; return ok({ id: `sent-${sends}` });
    }
    if (u.includes("/messages?")) {
      const query = decodeURIComponent(new URL(u).searchParams.get("q") ?? "");
      return ok({ messages: query.includes("mailer-daemon") ? Object.keys(bounces).map((id) => ({ id })) : [] });
    }
    const id = u.match(/\/messages\/([^?]+)\?/)?.[1];
    if (id && bounces[id]) return ok(gmailMsg(bounces[id]));
    return new Response("{}", { status: 404 });
  }));
  await q("select 1");
  await q("insert into oauth_tokens(provider,email,refresh_token,scopes) values ('google','manager@gmail.test','rt',$1)", [SCOPES.join(" ")]);
});
afterAll(() => { vi.stubGlobal("fetch", realFetch); });

const upload = async () => {
  const r = await createFromFile(FIXTURES["sample_4_invites.xlsx"]() as Buffer, "sample_4_invites.xlsx");
  if (!r.ok) throw new Error("rejected");
  return r.campaign_id;
};

describe("failed sends heal themselves", () => {
  it("a Gmail outage fails the invites visibly, then a manual retry sends each exactly once", async () => {
    failSend = true;
    const cid = await upload();
    let invites = await mail("INVITE");
    expect(invites).toHaveLength(4);
    expect(invites.every((e) => e.status === "failed" && /quota exceeded/.test(e.error ?? ""))).toBe(true);

    // automatic retry waits a minute so it does not hammer a struggling service
    expect((await retryFailed({ auto: true })).retried).toBe(0);

    failSend = false;
    const before = sends;
    expect(await retryFailed({ campaignId: cid })).toEqual({ retried: 4, sent: 4, failed: 0 });
    expect(sends - before).toBe(4);
    invites = await mail("INVITE");
    expect(invites.filter((e) => e.status === "retried")).toHaveLength(4);
    const fresh = invites.filter((e) => e.status === "sent");
    expect(fresh).toHaveLength(4);
    expect(fresh.every((e) => e.attempts === 2 && e.retry_of)).toBe(true);

    // pressing Retry again must not send anything twice
    expect(await retryFailed({ campaignId: cid })).toEqual({ retried: 0, sent: 0, failed: 0 });
    expect(sends - before).toBe(4);
  });

  it("the scheduler retries on its own, gives up after 3 attempts, and a person can still retry", async () => {
    failSend = true;
    const r = await sendEmail({ campaign_id: null, invitation_id: null, kind: "SUMMARY", to: "m@x.test", rendered: { subject: "Creator outreach summary", text: "INV-001 | DECLINED | -", html: "x" } });
    expect(r.status).toBe("failed");
    await q("update emails set created_at = now() - interval '5 minutes' where id=$1", [r.id]);
    failSend = false;
    const t = await runTick(new Date());
    expect(t.retried).toBe(1);
    const rows = await mail("SUMMARY");
    expect(rows.map((e) => e.status)).toEqual(["retried", "sent"]);

    failSend = true; // a stubborn failure: already attempted 3 times
    const stuck = await sendEmail({ campaign_id: null, invitation_id: null, kind: "SUMMARY", to: "stuck@x.test", rendered: { subject: "Creator outreach summary", text: "x", html: "x" }, attempts: 3 });
    await q("update emails set created_at = now() - interval '5 minutes' where id=$1", [stuck.id]);
    failSend = false;
    expect((await retryFailed({ auto: true })).retried).toBe(0);
    expect((await retryFailed()).retried).toBe(1); // manual ignores the cap
  });

  it("a retry still honours do-not-contact", async () => {
    failSend = true;
    const cid = await upload();
    const inv = (await q<{ id: string }>("select id from invitations where campaign_id=$1 and invite_id='INV-001'", [cid]))[0];
    await q("update invitations set do_not_contact=true where id=$1", [inv.id]);
    failSend = false;
    const before = sends;
    await retryFailed({ campaignId: cid });
    expect(sends - before).toBe(3); // 4 failed invites, one creator opted out meanwhile
    const blocked = await q<{ status: string; error: string }>("select status, error from emails where invitation_id=$1 and status='blocked'", [inv.id]);
    expect(blocked).toEqual([{ status: "blocked", error: "BLOCKED_DNC" }]);
  });
});

describe("daily sending cap", () => {
  it("stops at the cap with a clear error instead of getting the mailbox throttled", async () => {
    const used = Number((await q<{ n: string }>("select count(*) n from emails where mode='gmail' and status='sent' and created_at > now() - interval '24 hours'"))[0].n);
    process.env.GMAIL_DAILY_CAP = String(used + 1);
    const send = () => sendEmail({ campaign_id: null, invitation_id: null, kind: "SUMMARY", to: "cap@x.test", rendered: { subject: "Creator outreach summary", text: "x", html: "x" } });
    expect((await send()).status).toBe("sent");
    const r = await send();
    expect(r.status).toBe("failed");
    expect(r.error).toMatch(/^DAILY_CAP_REACHED/);
    delete process.env.GMAIL_DAILY_CAP;
  });
});

describe("bounce detection", () => {
  it("marks the email to a dead address as bounced, once, and ignores unrelated notices", async () => {
    const cid = await upload();
    const dead = (await q<{ to_email: string }>("select to_email from emails where campaign_id=$1 and kind='INVITE' and status='sent' limit 1", [cid]))[0].to_email;
    bounces = {
      b1: { from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", subject: "Delivery Status Notification (Failure)", body: `** Address not found **\n\nYour message wasn't delivered to ${dead} because the address couldn't be found.` },
      b2: { from: "mailer-daemon@googlemail.com", subject: "Delivery Status Notification (Failure)", body: "Your message wasn't delivered to someone.else@elsewhere.test because the domain doesn't exist." },
    };
    await throttleOff();
    const p = await pollInbox();
    expect(p).toMatchObject({ polled: true, bounced: expect.any(Number) });
    expect(p.bounced).toBeGreaterThanOrEqual(1);
    const rows = await q<{ status: string; error: string | null }>("select status, error from emails where lower(to_email)=lower($1) and kind='INVITE' and campaign_id=$2", [dead, cid]);
    expect(rows[0].status).toBe("bounced");
    expect(rows[0].error).toMatch(/^Bounced:/);
    expect((await q("select 1 from events where type='EMAIL_BOUNCED' and campaign_id=$1", [cid])).length).toBeGreaterThanOrEqual(1);
    const marks = await q<{ ignored_reason: string; body: string | null }>("select ignored_reason, body from messages where provider_id in ('gmail:b1','gmail:b2') order by provider_id");
    expect(marks.map((m) => m.ignored_reason)).toEqual(["bounce", "bounce_unmatched"]);
    expect(marks.every((m) => !m.body)).toBe(true); // nothing from the mail is kept

    await throttleOff();
    expect((await pollInbox()).bounced).toBe(0); // same notices are not processed twice
  });
});

describe("readiness", () => {
  const status = (items: { id: string; status: string }[], id: string) => items.find((i) => i.id === id)?.status;

  it("a healthy system passes every connector and brief audit", async () => {
    await runTick(new Date()); // records the scheduler heartbeat
    const items = await runReadiness();
    for (const id of ["db", "email", "scheduler", "subjects", "max", "rejected", "optout", "escalated", "summary"]) expect(status(items, id), id).toBe("pass");
  });

  it("flags a Gmail connection that lost a permission", async () => {
    await q("update oauth_tokens set scopes='https://www.googleapis.com/auth/gmail.send'");
    expect(status(await runReadiness(), "email")).toBe("fail");
    await q("update oauth_tokens set scopes=$1", [SCOPES.join(" ")]);
  });

  it("catches a bad subject, an over-max deal and mail to an opted-out creator", async () => {
    await q("insert into emails(kind,to_email,subject,text_body,mode,status) values ('INVITE','x@y.test','Collaboration invite without an ID','x','gmail','sent')");
    expect(status(await runReadiness(), "subjects")).toBe("fail");
    await q("delete from emails where subject='Collaboration invite without an ID'");
    expect(status(await runReadiness(), "subjects")).toBe("pass");

    const inv = (await q<{ id: string }>("select i.id from invitations i join creators cr on cr.id=i.creator_ref limit 1"))[0];
    await q("update invitations set agreed_fee = (select max_fee + 1 from creators where id = invitations.creator_ref), status='CONFIRMED' where id=$1", [inv.id]);
    expect(status(await runReadiness(), "max")).toBe("fail");
    await q("update invitations set agreed_fee=null, status='AWAITING_REPLY' where id=$1", [inv.id]);
    expect(status(await runReadiness(), "max")).toBe("pass");
  });
});

describe("an outage is loud, and nothing is sent twice after one", () => {
  it("an upload during an outage says so, and the health record flips both ways", async () => {
    failSend = true;
    const r = await createFromFile(FIXTURES["sample_4_invites.xlsx"]() as Buffer, "sample_4_invites.xlsx");
    if (!r.ok) throw new Error("rejected");
    expect(r.emails_sent).toBe(0);
    expect(r.warnings.find((w) => w.code === "EMAIL_SEND_FAILED")?.message).toMatch(/^4 of 4 invitation emails could not be sent\./);
    expect((await emailHealth())?.ok).toBe(false);
    const h = await (await healthGet()).json();
    expect(h.ok).toBe(true); // the app is up
    expect(h.email).toMatchObject({ ok: false });
    expect(h.email.message).toMatch(/could not be sent/i);

    failSend = false;
    await sendEmail({ campaign_id: null, invitation_id: null, kind: "SUMMARY", to: "ok@x.test", rendered: { subject: "Creator outreach summary", text: "x", html: "x" } });
    expect((await emailHealth())?.ok).toBe(true);
    expect((await (await healthGet()).json()).email).toMatchObject({ ok: true, message: null });
  });

  it("explains an expired Google token in plain words", () => {
    expect(friendlyEmailError("Google token error: Token has been expired or revoked.")).toMatch(/Reconnect Gmail in Settings/);
    expect(friendlyEmailError("GMAIL_NOT_CONNECTED")).toMatch(/Connect it in Settings/);
  });

  it("a second summary for the same campaign and manager is blocked, not sent", async () => {
    const cid = await upload();
    const send = () => sendEmail({ campaign_id: cid, invitation_id: null, kind: "SUMMARY", to: "mgr@x.test", rendered: { subject: "Creator outreach summary", text: "INV-001 | DECLINED | -", html: "x" } });
    const before = sends;
    expect((await send()).status).toBe("sent");
    expect(await send()).toMatchObject({ status: "blocked", error: "DUPLICATE_SUMMARY" });
    expect(sends - before).toBe(1);
  });

  it("Readiness fails the replies check when the last inbox check failed", async () => {
    await setState("gmail_poll", { ok: false, error: "Token has been expired or revoked." });
    const items = await runReadiness();
    expect(items.find((i) => i.id === "replies")).toMatchObject({ status: "fail" });
    await setState("gmail_poll", { ok: true, error: null });
  });
});

describe("reconnecting Gmail", () => {
  it("refuses a connection missing a permission and keeps the existing one", async () => {
    grantScopes = "https://www.googleapis.com/auth/gmail.send"; // the user ticked only one box
    await expect(completeConnect("code", "http://localhost")).rejects.toThrow(/did not grant: gmail\.readonly.*tick BOTH/);
    expect((await q<{ email: string }>("select email from oauth_tokens"))[0].email).toBe("manager@gmail.test");
    grantScopes = SCOPES.join(" ");
  });

  it("a good reconnect replaces the token and clears the stale outage record", async () => {
    await setState("email_health", { ok: false, error: "Token has been expired or revoked.", at: new Date().toISOString() });
    await setState("gmail_poll", { ok: false, error: "Token has been expired or revoked." });
    expect(await completeConnect("code", "http://localhost")).toBe("new@gmail.test");
    expect(await emailHealth()).toBeNull();
    expect(await getState("gmail_poll")).toBeNull();
    expect((await q<{ email: string; refresh_token: string }>("select email, refresh_token from oauth_tokens"))[0]).toEqual({ email: "new@gmail.test", refresh_token: "rt2" });
    expect((await (await healthGet()).json()).email).toBeUndefined(); // no banner until a send actually fails
  });

  it("the status page says plainly when Google rejects the saved token, and when it was connected", async () => {
    await q("update oauth_tokens set expires_at = now() - interval '1 minute'"); // force a refresh
    refreshFails = true;
    const bad = await (await statusGet()).json();
    expect(bad.connected).toBe(true); // a token is stored...
    expect(bad.problem).toMatch(/Reconnect Gmail in Settings/); // ...but it does not work
    refreshFails = false;
    const good = await (await statusGet()).json();
    expect(good.problem).toBeNull();
    expect(new Date(good.connected_at).getTime()).toBeGreaterThan(Date.now() - 10 * 60_000);
  });
});
