"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePrefs } from "@/lib/prefs";

interface Stats {
  campaigns: Record<string, number>; invitations: Record<string, number>; emails: Record<string, number>;
  fees: { confirmed: number; total: number; over_max: number; headroom: number };
  summary_minutes: { avg_min: number; n: number };
  recent: { type: string; rule: string | null; from_status: string; to_status: string; created_at: string; invite_id: string | null }[];
  per_campaign: { id: string; file_name: string; status: string; total: number; confirmed: number; declined: number; no_response: number; escalated: number; awaiting: number }[];
  config: { reminder_min: number; no_response_min: number; deadline_min: number; email_mode: string; ai: string; db: string; commit: string };
}
const ORDER = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED", "AWAITING_REPLY"] as const;
const COLOR: Record<string, string> = { CONFIRMED: "#1f9d5a", DECLINED: "#d6455a", NO_RESPONSE: "#8a93a6", ESCALATED: "#d99a1c", AWAITING_REPLY: "var(--accent)" };
const LABEL: Record<string, string> = { CONFIRMED: "Confirmed", DECLINED: "Declined", NO_RESPONSE: "No response", ESCALATED: "Escalated", AWAITING_REPLY: "Awaiting reply" };

function Donut({ data, hidden, hover, setHover }: { data: [string, number][]; hidden: Set<string>; hover: string | null; setHover: (k: string | null) => void }) {
  const shown = data.filter(([k]) => !hidden.has(k));
  const total = shown.reduce((a, [, n]) => a + n, 0);
  const R = 52, C = 2 * Math.PI * R;
  let off = 0;
  return (
    <svg viewBox="0 0 140 140" className="w-44 h-44 shrink-0" role="img" aria-label="Invitations by status">
      <circle cx="70" cy="70" r={R} fill="none" stroke="var(--line)" strokeWidth="18" />
      {total > 0 && shown.map(([k, n]) => { const len = (n / total) * C; const el = (
        <circle key={k} cx="70" cy="70" r={R} fill="none" stroke={COLOR[k]} strokeWidth={hover === k ? 22 : 18} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)} style={{ transition: "stroke-width .15s" }} />); off += len; return el; })}
      <text x="70" y="68" textAnchor="middle" fontSize="24" fontWeight="800" fill="var(--ink)">{hover ? data.find(([k]) => k === hover)?.[1] : total}</text>
      <text x="70" y="86" textAnchor="middle" fontSize="9" fill="var(--muted)">{hover ? LABEL[hover] : "invitations"}</text>
    </svg>
  );
}

export default function Dashboard() {
  const { prefs } = usePrefs();
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<string | null>(null);
  const [at, setAt] = useState<Date | null>(null);
  const load = useCallback(async () => {
    try { const r = await fetch("/api/stats", { cache: "no-store" }); const j = await r.json(); if (!r.ok || !j.ok) throw new Error(j.error || `HTTP ${r.status}`); setS(j); setErr(""); setAt(new Date()); }
    catch (e) { console.error("stats failed", e); setErr("Could not load live numbers. Showing the last data we had."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!prefs.refresh) return; const t = setInterval(load, prefs.refresh * 1000); return () => clearInterval(t); }, [prefs.refresh, load]);

  const data = useMemo<[string, number][]>(() => ORDER.map((k) => [k, s?.invitations[k] ?? 0] as [string, number]), [s]);
  const totalInv = data.reduce((a, [, n]) => a + n, 0);
  const decided = totalInv - (s?.invitations.AWAITING_REPLY ?? 0);

  return (
    <div className="space-y-6 fade-in" data-testid="dashboard">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-widest muted">Overview</p><h1 className="text-3xl font-extrabold tracking-tight">Good to see you</h1>
          <p className="muted text-sm">Every number below comes from the live database. {at && <>Updated {at.toLocaleTimeString()}{prefs.refresh ? ` · auto-refresh ${prefs.refresh}s` : " · auto-refresh off"}.</>}</p></div>
        <div className="flex gap-2"><button data-testid="dash-refresh" className="btn-ghost" onClick={load}>↻ Refresh</button><Link href="/" className="btn inline-flex items-center">+ New campaign</Link></div>
      </header>
      {err && <div role="alert" className="card p-3 text-sm" style={{ background: "var(--danger-bg)", color: "var(--danger)" }}>{err}</div>}

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card kpi"><span className="muted text-xs font-semibold">Campaigns</span><b data-testid="kpi-campaigns">{s ? Object.values(s.campaigns).reduce((a, b) => a + b, 0) : "–"}</b><span className="text-xs muted">{s?.campaigns.ACTIVE ?? 0} active · {s?.campaigns.COMPLETE ?? 0} complete · {s?.campaigns.REJECTED ?? 0} rejected</span></div>
        <div className="card kpi"><span className="muted text-xs font-semibold">Invitations dealt with</span><b data-testid="kpi-decided">{s ? `${decided}/${totalInv}` : "–"}</b><div className="bar mt-2"><i style={{ width: totalInv ? `${(decided / totalInv) * 100}%` : 0 }} /></div></div>
        <div className="card kpi"><span className="muted text-xs font-semibold">Confirmed fees</span><b data-testid="kpi-fees">₹{(s?.fees.total ?? 0).toLocaleString("en-IN")}</b><span className="text-xs muted">{s?.fees.confirmed ?? 0} {s?.fees.confirmed === 1 ? "deal" : "deals"} · ₹{(s?.fees.headroom ?? 0).toLocaleString("en-IN")} under approved max</span></div>
        <div className="card kpi"><span className="muted text-xs font-semibold">Deals above approved max</span><b data-testid="kpi-overmax" style={{ color: (s?.fees.over_max ?? 0) === 0 ? "#1f9d5a" : "var(--danger)" }}>{s?.fees.over_max ?? 0}</b><span className="text-xs muted">must always be 0 (was ~1 in 4)</span></div>
      </section>

      <section className="grid lg:grid-cols-5 gap-4">
        <div className="card p-5 lg:col-span-2">
          <h2 className="font-bold">Outcome mix</h2><p className="text-xs muted mb-3">Click a legend item to hide it.</p>
          <div className="flex items-center gap-4 flex-wrap">
            <Donut data={data} hidden={hidden} hover={hover} setHover={setHover} />
            <ul className="space-y-1.5 text-sm flex-1 min-w-[9rem]">
              {data.map(([k, n]) => (
                <li key={k}><button data-testid={`legend-${k}`} aria-pressed={!hidden.has(k)} onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)} onClick={() => setHidden((h) => { const x = new Set(h); x.has(k) ? x.delete(k) : x.add(k); return x; })}
                  className="flex items-center gap-2 w-full text-left" style={{ opacity: hidden.has(k) ? 0.4 : 1 }}><span className="dot" style={{ background: COLOR[k] }} />{LABEL[k]}<b className="ml-auto">{n}</b></button></li>
              ))}
            </ul>
          </div>
        </div>
        <div className="card p-5 lg:col-span-3">
          <h2 className="font-bold">Recent campaigns</h2><p className="text-xs muted mb-3">Click a row to open it.</p>
          {!s?.per_campaign.length ? <Empty /> : (
            <ul className="space-y-3">
              {s.per_campaign.map((c) => (
                <li key={c.id}><Link href={`/campaigns/${c.id}`} className="block rounded-xl p-2 -m-2 hover:bg-[color-mix(in_srgb,var(--accent)_6%,transparent)]">
                  <div className="flex justify-between text-sm"><span className="font-semibold truncate">{c.file_name}</span><span className={`pill pill-${c.status}`}>{c.status}</span></div>
                  <div className="flex h-2.5 rounded-full overflow-hidden mt-1.5" style={{ background: "var(--line)" }} title={`${c.confirmed} confirmed, ${c.declined} declined, ${c.no_response} no response, ${c.escalated} escalated, ${c.awaiting} awaiting`}>
                    {([["confirmed", "CONFIRMED"], ["declined", "DECLINED"], ["no_response", "NO_RESPONSE"], ["escalated", "ESCALATED"], ["awaiting", "AWAITING_REPLY"]] as const).map(([f, k]) => { const n = c[f]; return n ? <i key={k} style={{ width: `${(n / c.total) * 100}%`, background: COLOR[k] }} /> : null; })}
                  </div>
                </Link></li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="grid lg:grid-cols-5 gap-4">
        <div className="card p-5 lg:col-span-3">
          <h2 className="font-bold mb-3">Activity</h2>
          {!s?.recent.length ? <p className="muted text-sm">No decisions yet. Upload a roster and reply as a creator to see rules fire here.</p> : (
            <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
              {s.recent.map((e, i) => (
                <li key={i} className="py-2 flex items-center gap-3 text-sm"><span className="mono text-xs muted w-16">{e.invite_id ?? "–"}</span>
                  <span className={`pill pill-${e.from_status}`}>{LABEL[e.from_status] ?? e.from_status}</span>→<span className={`pill pill-${e.to_status}`}>{LABEL[e.to_status] ?? e.to_status}</span>
                  <span className="muted text-xs ml-auto">{e.rule ?? e.type} · {new Date(e.created_at).toLocaleTimeString()}</span></li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-5 lg:col-span-2">
          <h2 className="font-bold mb-3">Right now</h2>
          <dl className="text-sm space-y-2">
            <Row k="Avg upload → summary" v={s?.summary_minutes.n ? `${s.summary_minutes.avg_min.toFixed(1)} min` : "no summaries yet"} />
            <Row k="Emails written" v={String(Object.values(s?.emails ?? {}).reduce((a, b) => a + b, 0))} />
            <Row k="Reminder after" v={`${s?.config.reminder_min ?? "–"} min`} />
            <Row k="No response after" v={`${s?.config.no_response_min ?? "–"} min more`} />
            <Row k="Summary deadline" v={`${s?.config.deadline_min ?? "–"} min`} />
            <Row k="Email mode" v={s?.config.email_mode ?? "–"} />
            <Row k="Reply reader" v={s?.config.ai ?? "–"} />
            <Row k="Database" v={s?.config.db ?? "–"} />
          </dl>
          <Link href="/settings" className="text-sm underline mt-3 inline-block">Change dashboard settings →</Link>
        </div>
      </section>
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><dt className="muted">{k}</dt><dd className="font-semibold">{v}</dd></div>;
const Empty = () => <div className="text-center py-8"><p className="muted text-sm">No campaigns yet.</p><Link href="/" className="btn inline-block mt-3">Run the sample file</Link></div>;
