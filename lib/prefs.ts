"use client";
import { useCallback, useEffect, useState } from "react";

export interface Prefs { theme: string; density: "comfy" | "compact"; refresh: number; sort: string; hints: boolean; motion: boolean }
export const DEFAULT_PREFS: Prefs = { theme: "retro", density: "comfy", refresh: 15, sort: "newest", hints: true, motion: true };
const KEY = "glow-prefs";

export function applyPrefs(p: Prefs) {
  const d = document.documentElement;
  d.dataset.theme = p.theme; d.dataset.density = p.density; d.dataset.motion = p.motion ? "on" : "off";
}
export function readPrefs(): Prefs {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) || "{}"), ...(localStorage.getItem("glow-theme") ? { theme: localStorage.getItem("glow-theme")! } : {}) }; }
  catch { return DEFAULT_PREFS; }
}
export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  useEffect(() => { setPrefs(readPrefs()); }, []);
  const set = useCallback((patch: Partial<Prefs>) => {
    setPrefs((cur) => {
      const next = { ...cur, ...patch };
      applyPrefs(next);
      try { localStorage.setItem(KEY, JSON.stringify(next)); localStorage.setItem("glow-theme", next.theme); } catch { /* private mode: settings last for this tab only */ }
      return next;
    });
  }, []);
  const reset = useCallback(() => { setPrefs(DEFAULT_PREFS); applyPrefs(DEFAULT_PREFS); try { localStorage.removeItem(KEY); localStorage.removeItem("glow-theme"); } catch { /* ignore */ } }, []);
  return { prefs, set, reset };
}
