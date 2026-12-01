"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Status = "pass" | "warn" | "fail" | "info";
interface Item { id: string; group: "connector" | "brief" | "deliverable"; label: string; status: Status; detail: string }
const ICON: Record<Status, string> = { pass: "✓", warn: "!", fail: "✗", info: "i" };
const COLOR: Record<Status, string> = { pass: "#1f9d5a", warn: "#b7791f", fail: "var(--danger)", info: "var(--muted)" };
const GROUPS: { id: Item["group"]; title: string; hint: string }[] = [
  { id: "connector", title: "Connectors", hint: "The services the flow depends on, checked live." },
  { id: "brief", title: "Brief rules, audited on real data", hint: "Counts violations across every stored campaign. Each must be zero." },
  { id: "deliverable", title: "Deliverables", hint: "Submission items the app can verify about itself." },
];

export default function Readiness() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async (probe = false) => {
    setBusy(probe ? "ai" : "load"); setErr("");
    try {
      const r = await fetch(`/api/readiness${probe ? "?probe=1" : ""}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok || !j.items) throw new Error(j.error || `HTTP ${r.status}`);
      setItems(j.items);
    } catch (e) { console.error("readiness failed", e); setErr(e instanceof Error ? e.message : "Could not run the checks."); }
    finally { setBusy(""); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function testEmail() {
    const key = window.prompt("Admin key (CRON_SECRET). One sample email is sent to the connected mailbox only.");
    if (!key) return;
    setBusy("mail"); setMsg("");
    try {
      const r = await fetch("/api/admin/test-email", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ kind: "INVITE" }) });
      const j = await r.json();
      setMsg(r.ok ? `Sent to ${j.to}: ${j.subject}` : `Failed: ${j.error ?? r.status}`);
    } catch (e) { setMsg(`Failed: ${e instanceof Error ? e.message : "network error"}`); }
    finally { setBusy(""); load(); }
  }

  const counts = (items ?? []).reduce((a, i) => ({ ...a, [i.status]: (a[i.status] ?? 0) + 1 }), {} as Partial<Record<Status, number>>);
  return (
    <div className="space-y-6 fade-in" data-testid="readiness">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest muted">Delivery</p>
          <h1 className="text-3xl font-extrabold tracking-tight">Readiness</h1>
          <p className="muted max-w-2xl mt-1">Is every email being sent, read and decided as the brief says? Connectors are checked live, and the brief&apos;s hard rules are audited against everything stored.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button data-testid="rd-refresh" className="btn-ghost" disabled={!!busy} onClick={() => load()}>↻ Re-run checks</button>
          <button data-testid="rd-ai" className="btn-ghost" disabled={!!busy} onClick={() => load(true)}>{busy === "ai" ? "Calling Gemini…" : "Test Gemini"}</button>
          <button data-testid="rd-mail" className="btn" disabled={!!busy} onClick={testEmail}>{busy === "mail" ? "Sending…" : "Send test email"}</button>
        </div>
      </header>

      {err && <div role="alert" className="card p-3 text-sm" style={{ background: "var(--danger-bg)", color: "var(--danger)" }}>{err}</div>}
      {msg && <div role="status" data-testid="rd-msg" className="card p-3 text-sm">{msg}</div>}
      {items && <p className="text-sm" data-testid="rd-summary"><b style={{ color: COLOR.pass }}>{counts.pass ?? 0} pass</b> · <b style={{ color: COLOR.warn }}>{counts.warn ?? 0} warn</b> · <b style={{ color: COLOR.fail }}>{counts.fail ?? 0} fail</b></p>}

      {GROUPS.map((g) => (
        <section key={g.id} className="card p-5">
          <h2 className="font-bold">{g.title}</h2>
          <p className="text-xs muted mb-3">{g.hint}</p>
          {!items ? <p className="muted text-sm">Checking…</p> : (
            <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
              {items.filter((i) => i.group === g.id).map((i) => (
                <li key={i.id} data-testid={`rd-${i.id}`} data-status={i.status} className="py-2.5 flex gap-3">
                  <span aria-label={i.status} className="avatar !w-7 !h-7 text-sm shrink-0" style={{ color: COLOR[i.status], background: "transparent", border: `2px solid ${COLOR[i.status]}` }}>{ICON[i.status]}</span>
                  <div className="min-w-0"><div className="font-semibold text-sm">{i.label}</div><div className="text-sm muted break-words">{i.detail}</div></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="text-sm muted">Failed sends are retried automatically. To retry one campaign by hand, open it and use <b>Outbox → Retry failed</b>. See the wording of every email on <Link className="underline" href="/emails">Emails</Link>.</p>
    </div>
  );
}
