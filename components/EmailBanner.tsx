"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

/** Shows on every page while email sending is failing, so an outage never looks like "nothing happens". */
export default function EmailBanner() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const check = () => fetch("/api/health", { cache: "no-store" }).then((r) => r.json())
      .then((h) => { if (live) setMsg(h?.email && h.email.ok === false ? h.email.message : null); })
      .catch((e) => console.error("health check failed", e));
    check();
    const t = setInterval(check, 30000);
    return () => { live = false; clearInterval(t); };
  }, []);
  if (!msg) return null;
  return (
    <div role="alert" data-testid="email-down" className="card p-3 mb-5 text-sm font-semibold" style={{ background: "var(--danger-bg)", color: "var(--danger)" }}>
      {msg} <Link href="/settings" className="underline">Open Settings</Link>
    </div>
  );
}
