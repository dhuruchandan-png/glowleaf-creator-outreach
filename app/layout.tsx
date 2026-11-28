import type { Metadata } from "next";
import Link from "next/link";
import { cfg } from "@/lib/config";
import "./globals.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Glowleaf Creator Outreach", description: "Upload a creator roster. Hear back once, within 2 hours." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const c = cfg();
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <header className="border-b-[1.5px] border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]">
          <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between">
            <Link href="/" className="font-bold tracking-tight">Glowleaf Creator Outreach</Link>
            <nav className="text-sm flex gap-4"><Link href="/">Home</Link><Link href="/about">About</Link></nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl w-full px-4 py-6 flex-1">{children}</main>
        <footer data-testid="footer" className="border-t border-[var(--line)] text-xs text-[var(--muted)]">
          <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap gap-x-6 gap-y-1">
            <span>commit <code data-testid="footer-commit">{c.commit}</code></span>
            <span>email mode: <b>{c.emailMode}</b></span>
            <span>AI: <b>{c.hasGemini ? "gemini" : "rule fallback"}</b></span>
          </div>
        </footer>
      </body>
    </html>
  );
}
