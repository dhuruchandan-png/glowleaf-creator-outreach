import type { Metadata } from "next";
import Link from "next/link";
import EmailBanner from "@/components/EmailBanner";
import Sidebar from "@/components/Sidebar";
import { cfg } from "@/lib/config";
import "./globals.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Glowleaf Creator Outreach", description: "Upload a creator roster. Hear back once, within 2 hours." };

const THEME_SCRIPT = `try{var d=document.documentElement,p=JSON.parse(localStorage.getItem("glow-prefs")||"{}"),t=localStorage.getItem("glow-theme")||p.theme;if(t)d.dataset.theme=t;d.dataset.density=p.density||"comfy";d.dataset.motion=p.motion===false?"off":"on"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const c = cfg();
  return (
    <html lang="en" data-theme="retro" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body className="min-h-screen md:flex">
        <Sidebar commit={c.commit} />
        <div className="flex-1 min-w-0 flex flex-col">
        <main className="mx-auto max-w-6xl w-full px-4 md:px-8 py-6 md:py-8 flex-1"><EmailBanner />{children}</main>
        <footer data-testid="footer" className="border-t text-xs muted" style={{ borderColor: "var(--line)" }}>
          <div className="mx-auto max-w-6xl px-4 py-4 flex flex-wrap gap-x-6 gap-y-1">
            <span>commit <code data-testid="footer-commit">{c.commit}</code></span>
            <span>email mode: <b>{c.emailMode}</b></span>
            <span>AI: <b>{c.hasGemini ? "gemini" : "rule fallback"}</b></span>
          </div>
        </footer>
        </div>
      </body>
    </html>
  );
}
