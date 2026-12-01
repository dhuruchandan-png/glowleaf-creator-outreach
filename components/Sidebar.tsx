"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeSwitcher from "./ThemeSwitcher";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "▦" },
  { href: "/", label: "Campaigns", icon: "✉" },
  { href: "/how-it-works", label: "How it works", icon: "◎" },
  { href: "/emails", label: "Emails", icon: "✎" },
  { href: "/readiness", label: "Readiness", icon: "✓" },
  { href: "/settings", label: "Settings", icon: "⚙" },
  { href: "/about", label: "Rules", icon: "§" },
];

export default function Sidebar({ commit }: { commit: string }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" || path.startsWith("/campaigns") : path.startsWith(h));
  return (
    <aside className="side md:sticky md:top-0 md:h-screen md:w-60 shrink-0 flex md:flex-col gap-2 p-3 md:p-4 overflow-x-auto md:overflow-visible" aria-label="Main navigation">
      <Link href="/dashboard" className="flex items-center gap-2 font-bold tracking-tight md:mb-4 shrink-0">
        <span className="avatar !w-9 !h-9">G</span><span className="hidden md:block leading-tight">Glowleaf<br /><span className="muted text-xs font-medium">Creator Outreach</span></span>
      </Link>
      <nav className="flex md:flex-col gap-1">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} data-testid={`nav-${n.label.toLowerCase().replace(/\s+/g, "-")}`} aria-current={active(n.href) ? "page" : undefined} className="navlink">
            <span aria-hidden className="w-5 text-center">{n.icon}</span><span>{n.label}</span>
          </Link>
        ))}
      </nav>
      <div className="md:mt-auto flex md:flex-col gap-2 items-center md:items-stretch ml-auto md:ml-0 shrink-0">
        <ThemeSwitcher />
        <span className="hidden md:block text-[11px] muted">build <code>{commit}</code></span>
      </div>
    </aside>
  );
}
