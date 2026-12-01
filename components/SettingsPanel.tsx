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
  const flash = (m: string) => { setSaved(m); setTimeout(() => setSaved(""), 1500); };
  const change = (p: Parameters<typeof set>[0], m = "Saved") => { set(p); flash(m); };

  return (
    <div className="space-y-6 fade-in max-w-3xl" data-testid="settings">
      <header className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest muted">Preferences</p><h1 className="text-3xl font-extrabold tracking-tight">Dashboard settings</h1></div>
        <span role="status" data-testid="saved" className="text-sm font-semibold" style={{ color: "#1f9d5a", minHeight: "1.2rem" }}>{saved && `✓ ${saved}`}</span></header>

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
