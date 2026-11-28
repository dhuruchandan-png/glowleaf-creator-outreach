import type { Metadata } from "next";
import Link from "next/link";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { cfg } from "@/lib/config";
import "./globals.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Glowleaf Creator Outreach", description: "Upload a creator roster. Hear back once, within 2 hours." };

const THEME_SCRIPT = `try{var t=localStorage.getItem("glow-theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const c = cfg();
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body className="min-h-screen flex flex-col">
        <header className="sticky top-0 z-20 backdrop-blur border-b" style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--bg) 85%, transparent)" }}>
          <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between gap-3">
            <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
              <span className="avatar !w-8 !h-8 text-sm">G</span>Glowleaf <span className="muted font-medium hidden sm:inline">Creator Outreach</span>
            </Link>
            <nav className="flex items-center gap-4 text-sm font-medium">
              <Link href="/" className="hover:underline">Home</Link>
              <Link href="/about" className="hover:underline">About</Link>
              <ThemeSwitcher />
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl w-full px-4 py-8 flex-1">{children}</main>
        <footer data-testid="footer" className="border-t text-xs muted" style={{ borderColor: "var(--line)" }}>
          <div className="mx-auto max-w-6xl px-4 py-4 flex flex-wrap gap-x-6 gap-y-1">
            <span>commit <code data-testid="footer-commit">{c.commit}</code></span>
            <span>email mode: <b>{c.emailMode}</b></span>
            <span>AI: <b>{c.hasGemini ? "gemini" : "rule fallback"}</b></span>
          </div>
        </footer>
      </body>
    </html>
  );
}
