"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
const CHIPS = ["Yes, happy to", "I can do it for 12000", "I need 20000, I have 200k followers", "OK 14000 works", "Not this time", "Need exclusivity + ad usage", "Hmm, maybe?", "Please stop emailing me"];
const inr = (n: number | null | undefined) => (n == null ? "-" : "₹" + n.toLocaleString("en-IN"));
const t = (d: any) => new Date(d).toLocaleTimeString();

export default function CampaignView({ id }: { id: string }) {
  const [data, setData] = useState<any>(null);
  const [emails, setEmails] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [inviteId, setInviteId] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/campaigns/${id}`);
      const j = await r.json();
      if (!r.ok) { setErr(j.error ?? "Could not load this campaign."); return; }
      setData(j);
      const [e, m, ev] = await Promise.all(["emails", "messages", "events"].map((p) => fetch(`/api/campaigns/${id}/${p}`).then((x) => x.json())));
      setEmails(e.emails ?? []); setMessages(m.messages ?? []); setEvents(ev.events ?? []);
      setErr("");
    } catch { setErr("Connection problem. Retrying…"); }
  }, [id]);
  useEffect(() => { load(); const i = setInterval(load, 5000); return () => clearInterval(i); }, [load]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  useEffect(() => { if (!inviteId && data?.invitations?.[0]) setInviteId(data.invitations[0].invite_id); }, [data, inviteId]);

  async function sendReply() {
    if (!body.trim()) return;
    setBusy(true);
    try {
      const r = await fetch("/api/replies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invite_id: inviteId, body, campaign_id: id }) });
      setLast(await r.json()); setBody(""); await load();
    } finally { setBusy(false); }
  }
  async function ffwd() {
    setBusy(true);
    try { setLast({ advance: await (await fetch(`/api/campaigns/${id}/advance`, { method: "POST" })).json() }); await load(); } finally { setBusy(false); }
  }

  const timeline = useMemo(() => {
    if (!sel) return [];
    const items: any[] = [];
    emails.filter((e) => e.invitation_id === sel).forEach((e) => items.push({ at: e.created_at, k: "email", e }));
    messages.filter((m) => m.invitation_id === sel).forEach((m) => items.push({ at: m.received_at, k: "reply", m }));
    events.filter((e) => e.invitation_id === sel).forEach((e) => items.push({ at: e.created_at, k: "event", e }));
    return items.sort((a, b) => +new Date(a.at) - +new Date(b.at));
  }, [sel, emails, messages, events]);

  if (err && !data) return <div className="card p-6"><h1 className="font-bold">Campaign unavailable</h1><p className="text-sm mt-2">{err}</p><a href="/" className="underline text-sm">Back to home</a></div>;
  if (!data) return <p className="text-[var(--muted)]">Loading…</p>;
  const c = data.campaign;
  const left = c.deadline_at ? new Date(c.deadline_at).getTime() - now : 0;
  const fmt = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m ${String(s % 60).padStart(2, "0")}s`; };
  const lastAction = (invId: string) => { const e = [...events].reverse().find((x) => x.invitation_id === invId && x.type !== "BLOCKED_DNC"); return e ? `${e.detail?.rule ?? e.type}${e.detail?.reason ? ` · ${e.detail.reason}` : ""}` : "invited"; };
  const summaryMail = emails.filter((e) => e.kind === "SUMMARY");
  const selInv = data.invitations.find((i: any) => i.id === sel);

  return (
    <div className="space-y-6">
      <section className="card p-5 flex flex-wrap gap-4 justify-between items-start">
        <div>
          <h1 className="text-2xl font-bold">{c.file_name}</h1>
          <p className="text-sm text-[var(--muted)]">Uploaded {new Date(c.created_at).toLocaleString()}</p>
          <div className="mt-2 flex flex-wrap gap-2" data-testid="counts">
            <span className={`pill pill-${c.status}`} data-testid="campaign-status">{c.status}</span>
            {Object.entries(data.counts).map(([s, n]) => <span key={s} className={`pill pill-${s}`}>{s} {String(n)}</span>)}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs uppercase tracking-wider text-[var(--muted)]">2-hour deadline</div>
          <div className="text-2xl font-mono" data-testid="countdown">{c.status === "ACTIVE" ? fmt(left) : c.status === "COMPLETE" ? "done" : "—"}</div>
        </div>
      </section>
      {err && <p className="text-sm" style={{ color: "var(--warn)" }}>{err}</p>}

      <section className="card overflow-x-auto">
        <table className="w-full" data-testid="invites-table">
          <thead><tr><th>Invite</th><th>Creator</th><th>Email</th><th>Std / Max</th><th>Offer</th><th>Status</th><th>Agreed</th><th>Flags</th><th>Last action</th></tr></thead>
          <tbody>
            {data.invitations.map((i: any) => (
              <tr key={i.id} className="cursor-pointer hover:bg-[#efe6d2]" data-testid={`row-${i.invite_id}`} onClick={() => setSel(i.id)}>
                <td className="font-mono font-bold">{i.invite_id}</td>
                <td>{i.creator_name || "—"}</td>
                <td className="text-xs">{i.creator_email}</td>
                <td>{inr(i.standard_fee)} / {inr(i.max_fee)}</td>
                <td>{inr(i.current_offer)}</td>
                <td><span className={`pill pill-${i.status}`} data-testid={`status-${i.invite_id}`}>{i.status}</span></td>
                <td>{inr(i.agreed_fee)}</td>
                <td className="text-xs">{[i.max_offer_used && "max offer", i.clarification_used && "clarified", i.reminder_used && "reminded", i.do_not_contact && "opted out"].filter(Boolean).join(", ") || "—"}</td>
                <td className="text-xs">{lastAction(i.id)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {c.status !== "REJECTED" && (
        <section className="card p-5" data-testid="simulate">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold">Simulate creator reply</h2>
            <button data-testid="ffwd" className="btn-ghost" disabled={busy || c.status !== "ACTIVE"} onClick={ffwd}>⏩ Fast-forward timers (demo)</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">{CHIPS.map((x) => <button key={x} data-testid={`simulate-chip-${x.slice(0, 12).replace(/\W+/g, "-").toLowerCase()}`} className="btn-ghost" onClick={() => setBody(x)}>{x}</button>)}</div>
          <div className="mt-3 flex flex-col md:flex-row gap-3">
            <select data-testid="simulate-invite" className="border-[1.5px] border-[var(--ink)] rounded-md px-2 py-2 bg-white text-sm" value={inviteId} onChange={(e) => setInviteId(e.target.value)}>
              {data.invitations.map((i: any) => <option key={i.id} value={i.invite_id}>{i.invite_id} — {i.creator_name || i.creator_email}</option>)}
            </select>
            <textarea data-testid="simulate-body" className="flex-1 border-[1.5px] border-[var(--ink)] rounded-md px-3 py-2 bg-white text-sm" rows={2} placeholder="Type the creator's reply…" value={body} onChange={(e) => setBody(e.target.value)} />
            <button data-testid="simulate-send" className="btn" disabled={busy || !body.trim()} onClick={sendReply}>Send</button>
          </div>
          {last && (
            <pre data-testid="simulate-result" className="mt-3 text-xs bg-white border border-[var(--line)] rounded-md p-3 overflow-x-auto">
              {last.decision ? `${last.invite_id}: ${last.decision.rule} · ${last.decision.from} → ${last.decision.to}\nemails sent: ${last.emails_sent?.join(" | ") || "none"}${last.classification ? `\nintent ${last.classification.intent}, fee ${last.classification.fee ?? "-"}${last.classification.source === "fallback" ? " (rule fallback)" : ""}` : ""}` : last.advance ? `reminders ${last.advance.reminders}, no response ${last.advance.no_response}, summaries ${last.advance.summaries}` : last.error ?? JSON.stringify(last)}
            </pre>
          )}
        </section>
      )}

      <section className="card p-5" data-testid="summary">
        <div className="flex justify-between items-center">
          <h2 className="font-bold">Creator outreach summary</h2>
          <button className="btn-ghost" onClick={() => { navigator.clipboard?.writeText(data.summary_lines.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <pre data-testid="summary-text" className="mt-3 bg-white border border-[var(--line)] rounded-md p-3 text-sm font-mono">{data.summary_lines.join("\n")}</pre>
        <p className="text-xs text-[var(--muted)] mt-2" data-testid="summary-sent">
          {c.summary_sent_at ? `Sent to ${summaryMail.map((e) => e.to).join(", ") || "manager"} at ${new Date(c.summary_sent_at).toLocaleString()}` : "Not sent yet — goes out once every invitation is final."}
        </p>
      </section>

      <section className="card p-5" data-testid="outbox">
        <h2 className="font-bold mb-2">Outbox ({emails.length})</h2>
        <div className="divide-y divide-[var(--line)]">
          {emails.map((e) => (
            <details key={e.id} className="py-2">
              <summary className="cursor-pointer text-sm flex flex-wrap gap-x-3 gap-y-1">
                <b>{e.subject}</b><span className="pill">{e.kind}</span><span className="text-[var(--muted)]">to {e.to}</span>
                <span className="text-[var(--muted)]">{e.status}{e.error ? ` (${e.error})` : ""}</span><span className="text-[var(--muted)]">{t(e.created_at)}</span>
              </summary>
              <pre className="mt-2 text-xs bg-white border border-[var(--line)] rounded-md p-3">{e.body}</pre>
            </details>
          ))}
          {!emails.length && <p className="text-sm text-[var(--muted)]">No emails yet.</p>}
        </div>
      </section>

      {sel && selInv && (
        <aside data-testid="timeline" className="fixed inset-y-0 right-0 w-full max-w-lg bg-[var(--card)] border-l-[1.5px] border-[var(--ink)] shadow-2xl overflow-y-auto p-5 z-10">
          <div className="flex justify-between items-center">
            <h2 className="font-bold">{selInv.invite_id} timeline</h2>
            <button className="btn-ghost" onClick={() => setSel(null)}>Close</button>
          </div>
          <div className="mt-4 space-y-3">
            {timeline.map((x, k) => (
              <div key={k} className="border border-[var(--line)] rounded-md bg-white p-3 text-xs">
                <div className="text-[var(--muted)]">{t(x.at)} · {x.k === "email" ? `email out (${x.e.kind})` : x.k === "reply" ? "reply in" : `event ${x.e.type}`}</div>
                {x.k === "email" && <div className="mt-1"><b>{x.e.subject}</b> <span className="text-[var(--muted)]">→ {x.e.to} · {x.e.status}</span></div>}
                {x.k === "reply" && (
                  <div className="mt-1">
                    <p>“{x.m.body}”</p>
                    {x.m.ignored_reason && <p className="text-[var(--muted)]">ignored: {x.m.ignored_reason}</p>}
                    {x.m.intent && <>
                      {x.m.class_source === "fallback" && <span className="pill mt-1" style={{ background: "#fff3cd" }}>AI unavailable — rule fallback used</span>}
                      <pre className="mt-1 bg-[#f5f0e6] p-2 rounded">{JSON.stringify({ source: x.m.class_source, intent: x.m.intent, fee: x.m.fee, fee_quote: x.m.fee_quote, extra_requests: x.m.extra_requests, opt_out: x.m.opt_out, guard_notes: x.m.guard_notes }, null, 2)}</pre>
                    </>}
                  </div>
                )}
                {x.k === "event" && <div className="mt-1">{x.e.from_status && `${x.e.from_status} → ${x.e.to_status}`} {x.e.detail?.rule && <b>rule {x.e.detail.rule}</b>} {x.e.detail?.reason && `· ${x.e.detail.reason}`}</div>}
              </div>
            ))}
            {!timeline.length && <p className="text-sm text-[var(--muted)]">Nothing yet.</p>}
          </div>
        </aside>
      )}
    </div>
  );
}
