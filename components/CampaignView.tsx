"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
const CHIPS = ["Yes, happy to", "I can do it for 12000", "I need 20000, I have 200k followers", "OK 14000 works", "Not this time", "Need exclusivity + ad usage", "Hmm, maybe?", "Please stop emailing me"];
const STATUSES = ["AWAITING_REPLY", "CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
const LABEL: Record<string, string> = { AWAITING_REPLY: "Awaiting", CONFIRMED: "Confirmed", DECLINED: "Declined", NO_RESPONSE: "No response", ESCALATED: "Escalated" };
const inr = (n: number | null | undefined) => (n == null ? "-" : "₹" + n.toLocaleString("en-IN"));
const tm = (d: any) => new Date(d).toLocaleTimeString();
const flags = (i: any) => [i.max_offer_used && "max offer", i.clarification_used && "clarified", i.reminder_used && "reminded", i.do_not_contact && "opted out"].filter(Boolean) as string[];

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
  const [filter, setFilter] = useState("ALL");
  const [sort, setSort] = useState("order");
  const [view, setView] = useState<"table" | "cards">("table");
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"summary" | "outbox" | "activity">("summary");
  const [kind, setKind] = useState("ALL");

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
  async function retryFailed() {
    setBusy(true);
    try {
      const j = await (await fetch(`/api/campaigns/${id}/retry`, { method: "POST" })).json();
      setLast({ retry: j });
      await load();
    } finally { setBusy(false); }
  }
  async function ffwd() {
    setBusy(true);
    try { setLast({ advance: await (await fetch(`/api/campaigns/${id}/advance`, { method: "POST" })).json() }); await load(); } finally { setBusy(false); }
  }

  const invs: any[] = data?.invitations ?? [];
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = invs.filter((i) => (filter === "ALL" || i.status === filter) && (!q || `${i.invite_id} ${i.creator_name} ${i.creator_email}`.toLowerCase().includes(q)));
    const cmp: Record<string, (a: any, b: any) => number> = {
      order: () => 0,
      status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
      name: (a, b) => (a.creator_name || "").localeCompare(b.creator_name || ""),
      fee: (a, b) => (b.agreed_fee ?? b.current_offer) - (a.agreed_fee ?? a.current_offer),
    };
    return [...list].sort(cmp[sort]);
  }, [invs, filter, sort, query]);

  const timeline = useMemo(() => {
    if (!sel) return [];
    const items: any[] = [];
    emails.filter((e) => e.invitation_id === sel).forEach((e) => items.push({ at: e.created_at, k: "email", e }));
    messages.filter((m) => m.invitation_id === sel).forEach((m) => items.push({ at: m.received_at, k: "reply", m }));
    events.filter((e) => e.invitation_id === sel).forEach((e) => items.push({ at: e.created_at, k: "event", e }));
    return items.sort((a, b) => +new Date(a.at) - +new Date(b.at));
  }, [sel, emails, messages, events]);

  if (err && !data) return <div className="card p-6"><h1 className="font-bold">Campaign unavailable</h1><p className="text-sm mt-2">{err}</p><a href="/" className="underline text-sm">Back to home</a></div>;
  if (!data) return <p className="muted">Loading…</p>;
  const c = data.campaign;
  const total = invs.length;
  const finals = invs.filter((i) => i.status !== "AWAITING_REPLY").length;
  const pct = total ? Math.round((finals / total) * 100) : 0;
  const left = c.deadline_at ? new Date(c.deadline_at).getTime() - now : 0;
  const fmt = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m ${String(s % 60).padStart(2, "0")}s`; };
  const lastAction = (invId: string) => { const e = [...events].reverse().find((x) => x.invitation_id === invId && x.type !== "BLOCKED_DNC"); return e ? `${e.detail?.rule ?? e.type}${e.detail?.reason ? ` · ${e.detail.reason}` : ""}` : "invited"; };
  const summaryMail = emails.filter((e) => e.kind === "SUMMARY");
  const selInv = invs.find((i) => i.id === sel);
  const kinds = [...new Set(emails.map((e) => e.kind))];
  const outbox = emails.filter((e) => kind === "ALL" || e.kind === kind);

  return (
    <div className="space-y-6 fade-in">
      <section className="hero p-6 md:p-8">
        <div className="flex flex-wrap gap-4 justify-between items-start">
          <div>
            <div className="flex items-center gap-2"><span className={`pill pill-${c.status}`} data-testid="campaign-status">{c.status}</span><span className="text-xs muted">{total} invitations</span></div>
            <h1 className="mt-2 text-2xl md:text-3xl font-extrabold tracking-tight">{c.file_name}</h1>
            <p className="text-sm muted">Uploaded {new Date(c.created_at).toLocaleString()}</p>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase tracking-wider muted">2-hour deadline</div>
            <div className="text-3xl font-bold mono" data-testid="countdown">{c.status === "ACTIVE" ? fmt(left) : c.status === "COMPLETE" ? "done" : "—"}</div>
          </div>
        </div>
        <div className="mt-5">
          <div className="flex justify-between text-xs font-semibold"><span>{finals} of {total} dealt with</span><span>{pct}%</span></div>
          <div className="bar mt-1"><i style={{ width: `${pct}%` }} /></div>
        </div>
      </section>
      {err && <p className="text-sm" style={{ color: "var(--danger)" }}>{err}</p>}

      <section className="grid grid-cols-2 md:grid-cols-6 gap-3" data-testid="counts">
        <button className="tile" aria-pressed={filter === "ALL"} onClick={() => setFilter("ALL")}><div className="text-2xl font-extrabold">{total}</div><div className="text-xs uppercase tracking-wider muted">All</div></button>
        {STATUSES.map((s) => (
          <button key={s} className="tile" aria-pressed={filter === s} onClick={() => setFilter(filter === s ? "ALL" : s)}>
            <div className="text-2xl font-extrabold">{data.counts[s] ?? 0}</div><div className="text-xs uppercase tracking-wider muted">{LABEL[s]}</div>
          </button>
        ))}
      </section>

      <section>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <input data-testid="search" className="input flex-1 min-w-[10rem]" placeholder="Search invite, creator or email…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select data-testid="filter-invites" aria-label="Filter by status" className="select" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="ALL">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
          </select>
          <select data-testid="sort-invites" aria-label="Sort" className="select" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="order">File order</option><option value="status">By status</option><option value="name">Creator A–Z</option><option value="fee">Fee, high to low</option>
          </select>
          <div className="seg" role="group" aria-label="View">
            <button aria-pressed={view === "table"} onClick={() => setView("table")}>Table</button>
            <button aria-pressed={view === "cards"} onClick={() => setView("cards")}>Cards</button>
          </div>
        </div>

        {view === "table" ? (
          <div className="card overflow-x-auto">
            <table className="w-full" data-testid="invites-table">
              <thead><tr><th>Invite</th><th>Creator</th><th>Std / Max</th><th>Offer</th><th>Status</th><th>Agreed</th><th>Flags</th><th>Last action</th></tr></thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id} className="row cursor-pointer" data-testid={`row-${i.invite_id}`} onClick={() => setSel(i.id)}>
                    <td className="mono font-bold">{i.invite_id}</td>
                    <td><div className="font-semibold">{i.creator_name || "—"}</div><div className="text-xs muted">{i.creator_email}</div></td>
                    <td className="whitespace-nowrap">{inr(i.standard_fee)} / {inr(i.max_fee)}</td>
                    <td className="font-semibold">{inr(i.current_offer)}</td>
                    <td><span className={`pill pill-${i.status}`} data-testid={`status-${i.invite_id}`}>{LABEL[i.status]}</span></td>
                    <td className="font-semibold">{inr(i.agreed_fee)}</td>
                    <td><div className="flex flex-wrap gap-1">{flags(i).map((f) => <span key={f} className="pill">{f}</span>)}{!flags(i).length && <span className="muted">—</span>}</div></td>
                    <td className="text-xs muted">{lastAction(i.id)}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={8} className="muted">No invitations match.</td></tr>}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="invites-cards">
            {rows.map((i) => (
              <button key={i.id} className="card p-4 text-left hover:-translate-y-0.5 transition-transform" data-testid={`card-${i.invite_id}`} onClick={() => setSel(i.id)}>
                <div className="flex items-center gap-3">
                  <span className="avatar">{(i.creator_name || i.creator_email)[0]?.toUpperCase()}</span>
                  <div className="min-w-0 flex-1"><div className="font-bold truncate">{i.creator_name || "—"}</div><div className="text-xs muted truncate">{i.invite_id} · {i.creator_email}</div></div>
                  <span className={`pill pill-${i.status}`}>{LABEL[i.status]}</span>
                </div>
                <div className="mt-4 flex justify-between text-xs muted"><span>Std {inr(i.standard_fee)}</span><span>Max {inr(i.max_fee)}</span></div>
                <div className="bar mt-1"><i style={{ width: `${Math.min(100, ((i.agreed_fee ?? i.current_offer) / i.max_fee) * 100)}%` }} /></div>
                <div className="mt-2 flex justify-between text-sm"><span className="muted">{i.agreed_fee != null ? "Agreed" : "Offer"}</span><b>{inr(i.agreed_fee ?? i.current_offer)}</b></div>
                <div className="mt-3 flex flex-wrap gap-1">{flags(i).map((f) => <span key={f} className="pill">{f}</span>)}</div>
              </button>
            ))}
            {!rows.length && <p className="muted text-sm">No invitations match.</p>}
          </div>
        )}
      </section>

      {c.status !== "REJECTED" && (
        <section className="card p-6" data-testid="simulate">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-bold text-lg">Simulate creator reply</h2><p className="text-xs muted">Runs the same pipeline as a real email reply.</p></div>
            <button data-testid="ffwd" className="btn-ghost" disabled={busy || c.status !== "ACTIVE"} onClick={ffwd}>⏩ Fast-forward timers (demo)</button>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="text-xs font-semibold muted">Invitation
              <select data-testid="simulate-invite" className="select w-full mt-1" value={inviteId} onChange={(e) => setInviteId(e.target.value)}>
                {invs.map((i) => <option key={i.id} value={i.invite_id}>{i.invite_id} — {i.creator_name || i.creator_email} ({LABEL[i.status]})</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold muted">Quick reply
              <select data-testid="simulate-preset" className="select w-full mt-1" value="" onChange={(e) => e.target.value && setBody(e.target.value)}>
                <option value="">Choose a preset…</option>{CHIPS.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">{CHIPS.map((x) => <button key={x} data-testid={`simulate-chip-${x.slice(0, 12).replace(/\W+/g, "-").toLowerCase()}`} className="btn-ghost" onClick={() => setBody(x)}>{x}</button>)}</div>
          <div className="mt-3 flex flex-col md:flex-row gap-3">
            <textarea data-testid="simulate-body" className="input flex-1" rows={2} placeholder="Type the creator's reply…" value={body} onChange={(e) => setBody(e.target.value)} />
            <button data-testid="simulate-send" className="btn md:self-stretch" disabled={busy || !body.trim()} onClick={sendReply}>Send reply</button>
          </div>
          {last && (
            <pre data-testid="simulate-result" className="mt-3 text-xs codebox p-3 overflow-x-auto">
              {last.decision ? `${last.invite_id}: ${last.decision.rule} · ${last.decision.from} → ${last.decision.to}\nemails sent: ${last.emails_sent?.join(" | ") || "none"}${last.classification ? `\nintent ${last.classification.intent}, fee ${last.classification.fee ?? "-"}${last.classification.source === "fallback" ? " (rule fallback)" : ""}` : ""}` : last.advance ? `reminders ${last.advance.reminders}, no response ${last.advance.no_response}, summaries ${last.advance.summaries}` : last.error ?? JSON.stringify(last)}
            </pre>
          )}
        </section>
      )}

      <section className="card">
        <div className="flex gap-1 px-3 pt-2 border-b" style={{ borderColor: "var(--line)" }} role="tablist">
          {([["summary", "Summary"], ["outbox", `Outbox (${emails.length})`], ["activity", `Activity (${events.length})`]] as const).map(([k, l]) => (
            <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <div className="p-5">
          {tab === "summary" && (
            <div data-testid="summary">
              <div className="flex justify-between items-center">
                <h2 className="font-bold">Creator outreach summary</h2>
                <button className="btn-ghost" onClick={() => { navigator.clipboard?.writeText(data.summary_lines.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied ✓" : "Copy"}</button>
              </div>
              <pre data-testid="summary-text" className="mt-3 codebox p-4 text-sm mono">{data.summary_lines.join("\n")}</pre>
              <p className="text-xs muted mt-2" data-testid="summary-sent">
                {c.summary_sent_at ? `Sent to ${summaryMail.map((e) => e.to).join(", ") || "manager"} at ${new Date(c.summary_sent_at).toLocaleString()}` : "Not sent yet — goes out once every invitation is final."}
              </p>
            </div>
          )}
          {tab === "outbox" && (
            <div data-testid="outbox">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-bold">Outbox</h2>
                {(() => { const bad = emails.filter((e) => e.status === "failed").length; return bad > 0 ? <button data-testid="retry-failed" className="btn" disabled={busy} onClick={retryFailed}>Retry {bad} failed</button> : null; })()}
                <select data-testid="filter-kind" aria-label="Filter by kind" className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="ALL">All kinds</option>{kinds.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <div className="divide-y" style={{ borderColor: "var(--line)" }}>
                {outbox.map((e) => (
                  <details key={e.id} className="py-2.5 group">
                    <summary className="cursor-pointer text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
                      <b>{e.subject}</b><span className="pill">{e.kind}</span><span className="muted">to {e.to}</span>
                      <span className={`pill ${e.status === "failed" || e.status === "blocked" || e.status === "bounced" ? "pill-REJECTED" : e.status === "retried" ? "" : "pill-CONFIRMED"}`}>{e.status}{e.error ? ` · ${e.error}` : ""}</span><span className="muted text-xs">{tm(e.created_at)}</span>
                    </summary>
                    <pre className="mt-2 text-xs codebox p-3">{e.body}</pre>
                  </details>
                ))}
                {!outbox.length && <p className="text-sm muted">No emails yet.</p>}
              </div>
            </div>
          )}
          {tab === "activity" && (
            <ul className="space-y-2" data-testid="activity">
              {[...events].reverse().map((e) => (
                <li key={e.id} className="text-sm flex flex-wrap gap-x-3">
                  <span className="muted text-xs mono">{tm(e.created_at)}</span>
                  <b>{e.type}</b>
                  {e.from_status && <span>{e.from_status} → {e.to_status}</span>}
                  {e.detail?.rule && <span className="pill">rule {e.detail.rule}</span>}
                  {e.invitation_id && <span className="muted">{invs.find((i) => i.id === e.invitation_id)?.invite_id}</span>}
                </li>
              ))}
              {!events.length && <p className="text-sm muted">No activity yet.</p>}
            </ul>
          )}
        </div>
      </section>

      {sel && selInv && (
        <div className="fixed inset-0 z-30 flex justify-end" style={{ background: "rgba(0,0,0,.35)" }} onClick={() => setSel(null)}>
          <aside data-testid="timeline" onClick={(e) => e.stopPropagation()} className="w-full max-w-lg h-full overflow-y-auto p-6 fade-in" style={{ background: "var(--bg)", borderLeft: "1px solid var(--line)" }}>
            <div className="flex justify-between items-start gap-3">
              <div>
                <h2 className="font-extrabold text-xl">{selInv.invite_id}</h2>
                <p className="text-sm muted">{selInv.creator_name} · {selInv.creator_email}</p>
                <span className={`pill pill-${selInv.status} mt-2`}>{LABEL[selInv.status]}</span>
              </div>
              <button className="btn-ghost" onClick={() => setSel(null)}>Close</button>
            </div>
            <div className="mt-5 space-y-3">
              {timeline.map((x, k) => (
                <div key={k} className="card p-3 text-xs">
                  <div className="muted">{tm(x.at)} · {x.k === "email" ? `email out (${x.e.kind})` : x.k === "reply" ? "reply in" : `event ${x.e.type}`}</div>
                  {x.k === "email" && <div className="mt-1"><b>{x.e.subject}</b> <span className="muted">→ {x.e.to} · {x.e.status}</span></div>}
                  {x.k === "reply" && (
                    <div className="mt-1">
                      <p className="text-sm">“{x.m.body}”</p>
                      {x.m.ignored_reason && <p className="muted">ignored: {x.m.ignored_reason}</p>}
                      {x.m.intent && <>
                        {x.m.class_source === "fallback" && <span className="pill mt-1" style={{ background: "rgba(245,170,30,.2)", color: "#b7791f" }}>AI unavailable — rule fallback used</span>}
                        <pre className="mt-1 codebox p-2">{JSON.stringify({ source: x.m.class_source, intent: x.m.intent, fee: x.m.fee, fee_quote: x.m.fee_quote, extra_requests: x.m.extra_requests, opt_out: x.m.opt_out, guard_notes: x.m.guard_notes }, null, 2)}</pre>
                      </>}
                    </div>
                  )}
                  {x.k === "event" && <div className="mt-1">{x.e.from_status && `${x.e.from_status} → ${x.e.to_status}`} {x.e.detail?.rule && <b>rule {x.e.detail.rule}</b>} {x.e.detail?.reason && `· ${x.e.detail.reason}`}</div>}
                </div>
              ))}
              {!timeline.length && <p className="text-sm muted">Nothing yet.</p>}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
