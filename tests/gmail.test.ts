import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

process.env.PGLITE_DIR = "memory";
delete process.env.DATABASE_URL;
delete process.env.RESEND_API_KEY;
delete process.env.GEMINI_API_KEY;
process.env.EMAIL_MODE = "gmail";
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";

import { q } from "@/lib/db";
import { cfg } from "@/lib/config";
import { createFromFile } from "@/lib/engine/campaign";
import { invitationsOf } from "@/lib/engine/repo";
import { pollInbox } from "@/lib/email/gmailInbox";
import { buildMime, parseGmailMessage, checkState, makeState } from "@/lib/google";
import { sendEmail } from "@/lib/email/send";
import { FIXTURES } from "@/lib/fixtures";

const b64u = (s: string) => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sentRaw: string[] = [];
const listQueries: string[] = [];
const header = (raw: string, name: string) => {
  const m = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8").match(new RegExp(`^${name}: (.*)$`, "mi"))?.[1] ?? "";
  const enc = m.match(/^=\?UTF-8\?B\?(.*)\?=$/);
  return enc ? Buffer.from(enc[1], "base64").toString("utf8") : m;
};
let inbox: Record<string, { from: string; subject: string; body: string }> = {};
const gmailMsg = (m: { from: string; subject: string; body: string }) => ({ payload: { headers: [{ name: "From", value: m.from }, { name: "Subject", value: m.subject }], mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", body: { data: b64u(m.body) } }, { mimeType: "text/html", body: { data: b64u(`<p>${m.body}</p>`) } }] } });

const realFetch = globalThis.fetch;
beforeAll(async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes("oauth2.googleapis.com/token")) return ok({ access_token: "tok", expires_in: 3600 });
    if (u.endsWith("/messages/send")) { sentRaw.push(JSON.parse(String(init?.body)).raw); return ok({ id: `sent-${sentRaw.length}` }); }
    if (u.includes("/messages?")) { listQueries.push(decodeURIComponent(new URL(u).searchParams.get("q") ?? "")); }
    if (u.includes("/messages?")) return ok({ messages: Object.keys(inbox).map((id) => ({ id })) });
    const id = u.match(/\/messages\/([^?]+)\?/)?.[1];
    if (id && inbox[id]) return ok(gmailMsg(inbox[id]));
    return new Response("{}", { status: 404 });
  }));
  await q("select 1");
});
afterAll(() => { vi.stubGlobal("fetch", realFetch); });

describe("Gmail MIME and parsing", () => {
  it("encodes non-ASCII subjects and keeps CRLF headers", () => {
    const raw = buildMime({ from: "G <g@x.com>", to: "a@b.com", subject: "[INV-001] Confirmed at ₹12,000", text: "hi ₹", html: "<p>hi</p>" });
    expect(raw).toMatch(/^From: G <g@x.com>\r\nTo: a@b.com\r\nSubject: =\?UTF-8\?B\?/);
    expect(header(b64u(raw), "Subject")).toBe("[INV-001] Confirmed at ₹12,000");
  });
  it("parses multipart replies and the sender address", () => {
    const p = parseGmailMessage("m1", gmailMsg({ from: "Riya K <Riya.Kapoor@Example.com>", subject: "Re: [INV-001] x", body: "yes 10000" }));
    expect(p).toMatchObject({ from: "riya.kapoor@example.com", subject: "Re: [INV-001] x", body: "yes 10000" });
  });
  it("accepts only fresh, signed OAuth state", () => {
    expect(checkState(makeState())).toBe(true);
    expect(checkState("1.abc")).toBe(false);
    expect(checkState(null)).toBe(false);
    expect(checkState(`${Date.now() - 11 * 60_000}.${makeState().split(".")[1]}`)).toBe(false);
  });
  it("falls back to log mode when no Google client is configured", () => {
    const id = process.env.GOOGLE_CLIENT_ID; delete process.env.GOOGLE_CLIENT_ID;
    expect(cfg().emailMode).toBe("log");
    process.env.GOOGLE_CLIENT_ID = id;
    expect(cfg().emailMode).toBe("gmail");
  });
});

describe("Gmail send and receive through the agentic flow", () => {
  it("fails loudly, not silently, when Gmail is not connected", async () => {
    const r = await sendEmail({ campaign_id: null, invitation_id: null, kind: "SUMMARY", to: "m@x.com", rendered: { subject: "Creator outreach summary", text: "x", html: "x" } });
    expect(r.status).toBe("failed");
    expect(r.error).toBe("GMAIL_NOT_CONNECTED");
    const row = (await q<{ error: string }>("select error from emails where id=$1", [r.id]))[0];
    expect(row.error).toMatch(/not connected/i);
  });

  it("invites go out through Gmail, replies are read back and decided, strangers are ignored, nothing repeats", async () => {
    await q("insert into oauth_tokens(provider,email,refresh_token) values ('google','manager@gmail.test','rt')");
    // no campaigns yet: the mailbox must not be searched at all
    expect(await pollInbox()).toMatchObject({ polled: false });
    expect(listQueries).toHaveLength(0);
    const up = await createFromFile(FIXTURES["sample_4_invites.xlsx"]() as Buffer, "sample_4_invites.xlsx");
    if (!up.ok) throw new Error("rejected");
    const cid = up.campaign_id;
    const mails = await q<{ kind: string; status: string; mode: string; provider_id: string | null }>("select kind,status,mode,provider_id from emails where campaign_id=$1", [cid]);
    expect(mails.filter((m) => m.kind === "INVITE")).toHaveLength(4);
    expect(mails.every((m) => m.mode === "gmail" && m.status === "sent" && m.provider_id)).toBe(true);
    expect(sentRaw.map((r) => header(r, "Subject")).every((s) => /^\[INV-00\d\]/.test(s))).toBe(true);

    const invs = await invitationsOf(cid);
    const emailOf = async (inviteId: string) => (await q<{ email: string }>("select cr.email from invitations i join creators cr on cr.id=i.creator_ref where i.campaign_id=$1 and i.invite_id=$2", [cid, inviteId]))[0].email;
    inbox = {
      m1: { from: `Creator <${await emailOf("INV-001")}>`, subject: "Re: [INV-001] Collaboration invite", body: "I can do it for 12000\n\nOn Mon, Glowleaf wrote:\n> Fee offered: ₹10,000" },
      m2: { from: "stranger@evil.test", subject: "Re: [INV-002] Collaboration invite", body: "Yes 9999 deal" },
      m3: { from: await emailOf("INV-004"), subject: "Re: [INV-004] Collaboration invite", body: "Yes, but I need exclusivity and to reuse it in ads" },
    };
    const before = sentRaw.length;
    const p = await pollInbox();
    expect(p).toMatchObject({ polled: true, handled: 2, unmatched: 1 });
    // both searches are limited to addresses we wrote to or heard from: replies from creators, failure notices naming them
    const replyQueries = listQueries.filter((x) => !x.includes("mailer-daemon"));
    expect(replyQueries).toHaveLength(1);
    expect(replyQueries[0]).toMatch(/^in:inbox newer_than:7d \(from:[^ ]+( OR from:[^ ]+)*\)$/);
    expect(replyQueries[0]).toContain(`from:${(await q<{ email: string }>("select email from creators where campaign_id=$1 limit 1", [cid]))[0].email.toLowerCase()}`);
    expect(listQueries.filter((x) => x.includes("mailer-daemon"))).toHaveLength(1);

    const after = Object.fromEntries((await invitationsOf(cid)).map((i) => [i.invite_id, i]));
    expect(after["INV-001"]).toMatchObject({ status: "CONFIRMED", agreed_fee: 12000 });
    expect(after["INV-002"].status).toBe("AWAITING_REPLY"); // the stranger could not decide it
    expect(after["INV-004"].status).toBe("ESCALATED");
    const subjects = sentRaw.slice(before).map((r) => header(r, "Subject"));
    expect(subjects.some((s) => /^\[INV-001\] Confirmed/.test(s))).toBe(true);
    expect(subjects).toContain("ESCALATION [INV-004]");
    expect(subjects.some((s) => /^\[INV-004\]/.test(s))).toBe(true); // neutral holding note
    expect(invs.length).toBe(4);

    // polling again (after the 20 s throttle) must not re-handle or re-send anything
    await q("update oauth_tokens set last_poll_at = now() - interval '1 minute'");
    const n = sentRaw.length;
    expect(await pollInbox()).toMatchObject({ polled: true, handled: 0, unmatched: 0 });
    expect(sentRaw.length).toBe(n);
    // and the throttle itself holds
    expect((await pollInbox()).polled).toBe(false);
  });
});
