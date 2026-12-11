"use client";
import { useEffect, useState } from "react";
import { THEMES } from "./ThemeSwitcher";
import { usePrefs } from "@/lib/prefs";

function Switch({ on, set, id, label, hint }: { on: boolean; set: (v: boolean) => void; id: string; label: string; hint: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div><div className="font-semibold text-sm">{label}</div><div className="text-xs muted">{hint}</div></div>
      <button role="switch" aria-checked={on} aria-label={label} data-testid={id} className="switch" onClick={() => set(!on)} />
    </div>
  );
}
export default function SettingsPanel() {
  const { prefs, set, reset } = usePrefs();
  const [cfg, setCfg] = useState<Record<string, string | number> | null>(null);
  const [saved, setSaved] = useState("");
  useEffect(() => { fetch("/api/stats").then((r) => r.json()).then((j) => setCfg(j.config)).catch((e) => console.error("config load failed", e)); }, []);
  const [gm, setGm] = useState<{ client_configured: boolean; connected: boolean; email: string | null; mode: string; last_poll_at: string | null; connected_at: string | null; problem: string | null } | null>(null);
  const [gmMsg, setGmMsg] = useState("");
  const loadGm = () => fetch("/api/google/status", { cache: "no-store" }).then((r) => r.json()).then(setGm).catch((e) => console.error("gmail status failed", e));
  useEffect(() => { loadGm(); const m = new URLSearchParams(window.location.search).get("gmail"); if (m) setGmMsg(m); }, []);
  const askKey = () => window.prompt("Admin key (CRON_SECRET)") ?? "";
  const connect = () => { const k = askKey(); if (k) window.location.href = `/api/google/connect?key=${encodeURIComponent(k)}`; };
  const disconnect = async () => {
    const k = askKey(); if (!k) return;
    const r = await fetch("/api/google/disconnect", { method: "POST", headers: { authorization: `Bearer ${k}` } });
    setGmMsg(r.ok ? "disconnected" : "error: wrong admin key"); loadGm();
  };
  const flash = (m: string) => { setSaved(m); setTimeout(() => setSaved(""), 1500); };
  const change = (p: Parameters<typeof set>[0], m = "Saved") => { set(p); flash(m); };

  return (
    <div className="space-y-6 fade-in max-w-3xl" data-testid="settings">
      <header className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest muted">Preferences</p><h1 className="text-3xl font-extrabold tracking-tight">Dashboard settings</h1></div>
        <span role="status" data-testid="saved" className="text-sm font-semibold" style={{ color: "#1f9d5a", minHeight: "1.2rem" }}>{saved && `✓ ${saved}`}</span></header>

      {/* The Gmail connect result goes at the top, where it cannot be missed. */}
      {gmMsg && (
        <div role="status" data-testid="gmail-msg" className="card p-3 text-sm font-semibold" style={{ color: gmMsg.startsWith("error") ? "var(--danger)" : "#1f9d5a" }}>
          Gmail: {gmMsg.startsWith("connected") ? `✓ ${gmMsg}. Sending is back on.` : gmMsg}
        </div>
      )}

      <section className="card p-5">
        <h2 className="font-bold">Appearance</h2>
        <p className="text-xs muted mb-3">Stored in this browser only.</p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button key={t.id} role="radio" aria-checked={prefs.theme === t.id} data-testid={`theme-${t.id}`} onClick={() => change({ theme: t.id }, `Theme: ${t.label}`)}
              className="tile text-center" data-theme={t.id} aria-pressed={prefs.theme === t.id} style={{ background: "var(--bg)", color: "var(--ink)" }}>
              <span className="block h-6 rounded-lg mb-1.5" style={{ background: "linear-gradient(135deg,var(--hero-a),var(--hero-b))" }} /><span className="text-xs font-semibold">{t.label}</span></button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-4 items-center">
          <label className="text-sm font-semibold flex items-center gap-2">Density
            <select data-testid="set-density" className="select" value={prefs.density} onChange={(e) => change({ density: e.target.value as "comfy" | "compact" }, "Density updated")}><option value="comfy">Comfortable</option><option value="compact">Compact</option></select></label>
        </div>
        <div className="divide-y" style={{ borderColor: "var(--line)" }}><Switch id="set-motion" on={prefs.motion} set={(v) => change({ motion: v })} label="Animations" hint="Turn off for a calmer screen." /></div>
      </section>

      <section className="card p-5">
        <h2 className="font-bold">Data</h2>
        <div className="mt-3 flex flex-wrap gap-4">
          <label className="text-sm font-semibold flex items-center gap-2">Dashboard auto-refresh
            <select data-testid="set-refresh" className="select" value={prefs.refresh} onChange={(e) => change({ refresh: Number(e.target.value) }, "Refresh updated")}>
              <option value={0}>Off</option><option value={5}>Every 5 s</option><option value={15}>Every 15 s</option><option value={30}>Every 30 s</option><option value={60}>Every minute</option></select></label>
          <label className="text-sm font-semibold flex items-center gap-2">Default campaign sort
            <select data-testid="set-sort" className="select" value={prefs.sort} onChange={(e) => change({ sort: e.target.value }, "Sort updated")}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option><option value="size">Size</option></select></label>
        </div>
      </section>

      <section className="card p-5" data-testid="gmail">
        <h2 className="font-bold">Email connection (Gmail OAuth)</h2>
        <p className="text-xs muted mb-3">Emails go out from the connected Gmail account and creator replies are read from its inbox, so no domain setup is needed.</p>
        <dl className="text-sm space-y-2">
          <div className="flex justify-between"><dt className="muted">Sending mode</dt><dd className="font-semibold" data-testid="gmail-mode">{gm?.mode ?? "…"}</dd></div>
          <div className="flex justify-between"><dt className="muted">Google client</dt><dd className="font-semibold">{gm ? (gm.client_configured ? "configured" : "missing GOOGLE_CLIENT_ID / SECRET") : "…"}</dd></div>
          <div className="flex justify-between"><dt className="muted">Mailbox</dt><dd className="font-semibold" data-testid="gmail-account">{gm ? (gm.connected ? gm.email : "not connected") : "…"}</dd></div>
          <div className="flex justify-between"><dt className="muted">Connected since</dt><dd className="font-semibold" data-testid="gmail-since">{gm?.connected_at ? new Date(gm.connected_at).toLocaleString() : "–"}</dd></div>
          <div className="flex justify-between"><dt className="muted">Google accepts the saved token</dt><dd className="font-semibold" data-testid="gmail-health" style={{ color: gm?.problem ? "var(--danger)" : "#1f9d5a" }}>{gm ? (gm.connected ? (gm.problem ? "No, reconnect needed" : "Yes") : "–") : "…"}</dd></div>
          <div className="flex justify-between"><dt className="muted">Last inbox check</dt><dd className="font-semibold">{gm?.last_poll_at ? new Date(gm.last_poll_at).toLocaleTimeString() : "never"}</dd></div>
        </dl>
        {gm?.problem && <p role="alert" data-testid="gmail-problem" className="mt-3 text-sm font-semibold" style={{ color: "var(--danger)" }}>{gm.problem}</p>}
        <div className="mt-3 flex gap-2 flex-wrap">
          <button data-testid="gmail-connect" className="btn" disabled={!gm?.client_configured} onClick={connect}>{gm?.connected ? "Reconnect Gmail" : "Connect Gmail"}</button>
          {gm?.connected && <button data-testid="gmail-disconnect" className="btn-ghost" onClick={disconnect}>Disconnect</button>}
        </div>
      </section>

      <section className="card p-5" data-testid="server-config">
        <h2 className="font-bold">Business rules <span className="pill ml-1">read-only</span></h2>
        <p className="text-xs muted mb-3">Fees and approvals live in your roster file, not here. These timers are set on the server so no one can loosen them from a browser.</p>
        <dl className="text-sm grid sm:grid-cols-2 gap-x-8 gap-y-2">
          {[["Reminder after", cfg ? `${cfg.reminder_min} min` : "…"], ["No response after reminder", cfg ? `${cfg.no_response_min} min` : "…"], ["Summary due within", cfg ? `${cfg.deadline_min} min` : "…"], ["Email mode", String(cfg?.email_mode ?? "…")], ["Reply reader", String(cfg?.ai ?? "…")], ["Database", String(cfg?.db ?? "…")]].map(([k, v]) => (
            <div key={k} className="flex justify-between"><dt className="muted">{k}</dt><dd className="font-semibold">{v}</dd></div>))}
        </dl>
      </section>

      <button data-testid="set-reset" className="btn-ghost" onClick={() => { reset(); flash("Back to defaults"); }}>Reset to defaults</button>
    </div>
  );
}
