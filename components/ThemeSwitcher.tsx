"use client";
import { useEffect, useState } from "react";

export const THEMES = [
  { id: "retro", label: "Retro PC" },
  { id: "glow", label: "Glow Beige" },
  { id: "midnight", label: "Midnight" },
  { id: "rose", label: "Rose" },
  { id: "forest", label: "Forest" },
  { id: "ocean", label: "Ocean" },
];

export default function ThemeSwitcher() {
  const [theme, setTheme] = useState("retro");
  useEffect(() => { setTheme(document.documentElement.dataset.theme || "retro"); }, []);
  function pick(id: string) {
    setTheme(id);
    document.documentElement.dataset.theme = id;
    try { localStorage.setItem("glow-theme", id); const p = JSON.parse(localStorage.getItem("glow-prefs") || "{}"); localStorage.setItem("glow-prefs", JSON.stringify({ ...p, theme: id })); } catch { /* private mode: theme just won't persist */ }
  }
  return (
    <label className="flex items-center gap-2 text-xs muted">
      <span className="hidden sm:inline">Theme</span>
      <select data-testid="theme-select" aria-label="Theme" className="select !py-1" value={theme} onChange={(e) => pick(e.target.value)}>
        {THEMES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
      </select>
    </label>
  );
}
