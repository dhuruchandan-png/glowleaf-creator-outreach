"use client";
import { useMemo, useState } from "react";
import { checkEmail, KIND_LABEL, renderSample, SAMPLE, SPEC_KINDS, type SpecKind } from "@/lib/email/spec";

const TO: Record<SpecKind, string> = {
  INVITE: "Creator", CONFIRM: "Creator", COUNTER_MAX: "Creator", POLITE_NO: "Creator", CLARIFY: "Creator", REMINDER: "Creator", HOLDING: "Creator",
  ESCALATION: "Brand manager", SUMMARY: "Brand manager", FILE_ERROR: "Brand manager",
};
const WHEN: Record<SpecKind, string> = {
  INVITE: "Right after a valid roster is uploaded, one per creator.",
  CONFIRM: "A creator clearly says yes to a fee at or below the approved maximum.",
  COUNTER_MAX: "A creator asks above the maximum. Sent once; never above max_fee.",
  POLITE_NO: "A creator still wants more after the counter.",
  CLARIFY: "The reply is unclear. Asked once, then treated as a no.",
  REMINDER: "No reply after the reminder window. Sent once.",
  HOLDING: "A creator asks for exclusivity, ad usage or other terms. Neither agrees nor refuses.",
  ESCALATION: "Same moment as the holding note. The manager decides.",
  SUMMARY: "Every invitation is final. Sent once, exactly one line per invitation.",
  FILE_ERROR: "The roster has any problem. Nothing is sent to creators.",
};

export default function EmailPreview() {
  const [kind, setKind] = useState<SpecKind>("INVITE");
  const [view, setView] = useState<"html" | "text">("html");
  const r = useMemo(() => renderSample(kind), [kind]);
  const checks = useMemo(() => checkEmail(kind, r), [kind, r]);
  const okAll = checks.every((c) => c.ok);

  return (
    <div className="space-y-6 fade-in" data-testid="emails-page">
      <header>
        <p className="text-xs font-bold uppercase tracking-widest muted">Copy</p>
        <h1 className="text-3xl font-extrabold tracking-tight">Emails</h1>
        <p className="muted max-w-2xl mt-1">Every email is a fixed template. The model never writes one. Pick an email to see it as the recipient does, and the brief rules it is checked against.</p>
      </header>

      <div className="grid lg:grid-cols-5 gap-4">
        <ul className="lg:col-span-2 space-y-2" aria-label="Emails">
          {SPEC_KINDS.map((k) => (
            <li key={k}><button data-testid={`email-${k}`} aria-current={kind === k} onClick={() => setKind(k)} className={`stage w-full text-left ${kind === k ? "on" : ""}`}>
              <span className="flex justify-between gap-2"><span className="font-semibold text-sm">{KIND_LABEL[k]}</span><span className="pill">{TO[k]}</span></span>
              <span className="block text-xs muted mt-0.5">{WHEN[k]}</span></button></li>
          ))}
        </ul>

        <div className="lg:col-span-3 space-y-4">
          <div className="card p-5">
            <dl className="text-sm space-y-1">
              <div className="flex gap-3"><dt className="muted w-14">To</dt><dd data-testid="email-to">{TO[kind] === "Creator" ? `${SAMPLE.name} <${SAMPLE.creator_email}>` : "manager@example.com"}</dd></div>
              <div className="flex gap-3"><dt className="muted w-14">Subject</dt><dd className="font-semibold break-words" data-testid="email-subject">{r.subject}</dd></div>
            </dl>
            <div className="seg mt-3" role="group" aria-label="Format"><button aria-pressed={view === "html"} onClick={() => setView("html")}>Formatted</button><button aria-pressed={view === "text"} onClick={() => setView("text")}>Plain text</button></div>
            <div className="mt-3 rounded-xl p-4" style={{ background: "#fff", color: "#1f2328", border: "1px solid var(--line)" }}>
              {view === "html"
                ? <div data-testid="email-html" dangerouslySetInnerHTML={{ __html: r.html }} />
                : <pre data-testid="email-text" className="mono text-sm" style={{ color: "#1f2328" }}>{r.text}</pre>}
            </div>
          </div>

          <div className="card p-5" data-testid="email-checks">
            <h2 className="font-bold flex items-center gap-2">Brief checks <span className={`pill ${okAll ? "pill-CONFIRMED" : "pill-REJECTED"}`}>{okAll ? "all pass" : "needs work"}</span></h2>
            <ul className="mt-2 space-y-1 text-sm">
              {checks.map((c) => <li key={c.label} className="flex gap-2"><span aria-hidden style={{ color: c.ok ? "#1f9d5a" : "var(--danger)" }}>{c.ok ? "✓" : "✗"}</span><span>{c.label}</span></li>)}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
