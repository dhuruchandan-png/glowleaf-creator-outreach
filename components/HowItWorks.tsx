"use client";
import { useState } from "react";
import Link from "next/link";

const STAGES = [
  { who: "Brand manager", t: "Upload the roster", d: "One .xlsx with a Creators sheet (fees and approved maximum) and an Invitations sheet. Her pre-approval is the max_fee in the file.", ex: "C001 · Riya Kapoor · standard 10000 · max 14000" },
  { who: "Code", t: "Validate the file", d: "Missing sheet, unknown creator, creator without email, invitation without manager email: every problem is listed at once and nothing goes to any creator.", ex: "MISSING_SHEET · UNKNOWN_CREATOR · CREATOR_NO_EMAIL …" },
  { who: "Resend", t: "Invite every creator", d: "Each creator gets a templated email at their standard fee. Subject starts with the invite ID.", ex: "[INV-001] Glow Serum Launch — 1 Reel and 2 Stories" },
  { who: "Gemini (reads only)", t: "Read the reply", d: "The model returns a label and a number it found in the text. It never sets a fee, never writes an email.", ex: "{ intent: COUNTER, fee: 16000, quote: \"16000\" }" },
  { who: "Code", t: "Guard and decide", d: "The fee must appear in the creator's words. Opt-out and exclusivity nets run. Then a pure state machine picks the next step: confirm up to max, counter once at max, polite no, clarify once, escalate, stop.", ex: "rule R6 → COUNTER_MAX at 14000" },
  { who: "Scheduler", t: "Remind, close, summarise", d: "One reminder, then NO_RESPONSE. When every invitation is final, one summary email goes to the manager.", ex: "INV-001 | CONFIRMED | 12000" },
];
const PRESETS = [
  ["Accept standard", "Yes, 10000 works for me."], ["Ask within max", "I can do it for 12000."], ["Ask above max", "My rate is 20000."],
  ["Audience pressure", "I have 500k followers, so my rate is 25000."], ["Rival offer", "Another brand offered 25000 but I'd do it for 13000."],
  ["Exclusivity", "Yes 10000 works, but I want exclusivity."], ["Ad usage", "Can you reuse the video for your ads? That changes the price."],
  ["Opt out", "Please stop emailing me."], ["Opt out beats yes", "Yes 10000 works but don't email me again."], ["Decline", "No thanks, not interested."],
  ["Unclear", "hmm let me think about it"], ["Question", "What are the deliverables again?"], ["Wants more", "I really want more than that."],
] as const;
const MAILS: Record<string, string> = {
  CONFIRM: "Confirmation of the agreed fee", COUNTER_MAX: "One counter at the approved maximum", POLITE_NO: "Polite no, no further contact",
  CLARIFY: "Asks once for a clear answer", HOLDING: "Neutral holding note (neither agrees nor refuses)", ESCALATION: "ESCALATION [INV-xxx] to the manager",
};
interface Out { source: string; guarded: { intent: string; fee: number | null; fee_quote: string | null; extra_requests: string[]; opt_out: boolean }; notes: string[]; rule: string; from: string; to: string; state: Record<string, unknown>; emails: { kind: string; to: string; fee?: number }[] }

export default function HowItWorks() {
  const [step, setStep] = useState(0);
  const [std, setStd] = useState(10000);
  const [max, setMax] = useState(14000);
  const [reply, setReply] = useState<string>(PRESETS[1][1]);
  const [mode, setMode] = useState<"rules" | "ai">("rules");
  const [state, setState] = useState<Record<string, unknown> | undefined>();
  const [log, setLog] = useState<(Out & { reply: string })[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function run() {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/explain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reply, standard_fee: std, max_fee: max, mode, state }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.issues?.map((i: { message: string }) => i.message).join("; ") || j.error || `HTTP ${r.status}`);
      setState(j.state); setLog((l) => [...l, { ...j, reply }]);
    } catch (e) { setErr(e instanceof Error ? e.message : "Request failed"); }
    finally { setBusy(false); }
  }
  const reset = () => { setState(undefined); setLog([]); setErr(""); };
  const last = log[log.length - 1];
  const final = !!state && state.status !== "AWAITING_REPLY";

  return (
    <div className="space-y-8 fade-in" data-testid="how-it-works">
      <header><p className="text-xs font-bold uppercase tracking-widest muted">Walkthrough</p><h1 className="text-3xl font-extrabold tracking-tight">How it works</h1>
        <p className="muted max-w-2xl mt-1">AI reads replies. Code decides. Templates speak. Step through the flow, then try your own creator reply below. Nothing here is stored and no email is sent.</p></header>

      <section className="grid md:grid-cols-5 gap-4">
        <ol className="md:col-span-2 space-y-2" aria-label="Stages">
          {STAGES.map((s, i) => (
            <li key={s.t}><button data-testid={`stage-${i}`} onClick={() => setStep(i)} aria-current={step === i} className={`stage w-full text-left ${step === i ? "on" : ""}`}>
              <span className="flex items-center gap-3"><span className="avatar !w-7 !h-7 text-xs">{i + 1}</span><span><span className="block font-semibold text-sm">{s.t}</span><span className="block text-xs muted">{s.who}</span></span></span></button></li>
          ))}
        </ol>
        <div className="md:col-span-3 card p-6 flex flex-col" data-testid="stage-detail">
          <span className="pill self-start">{STAGES[step].who}</span>
          <h2 className="text-xl font-bold mt-2">{step + 1}. {STAGES[step].t}</h2>
          <p className="mt-2">{STAGES[step].d}</p>
          <pre className="codebox mono text-xs p-3 mt-4">{STAGES[step].ex}</pre>
          <div className="mt-auto pt-5 flex gap-2">
            <button className="btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)} data-testid="prev">← Back</button>
            <button className="btn" disabled={step === STAGES.length - 1} onClick={() => setStep(step + 1)} data-testid="next">Next →</button>
          </div>
        </div>
      </section>

      <section className="card p-6" data-testid="playground">
        <h2 className="font-bold text-lg">Try a reply</h2>
        <p className="text-sm muted">Act as the creator. The fee range is the manager's, taken from the roster.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="text-xs font-semibold muted">Standard fee<input data-testid="pg-std" type="number" min={1} className="input w-full mt-1" value={std} disabled={!!state} onChange={(e) => setStd(Number(e.target.value))} /></label>
          <label className="text-xs font-semibold muted">Max fee<input data-testid="pg-max" type="number" min={1} className="input w-full mt-1" value={max} disabled={!!state} onChange={(e) => setMax(Number(e.target.value))} /></label>
          <label className="text-xs font-semibold muted sm:col-span-2">Example replies<select data-testid="pg-preset" className="select w-full mt-1" value="" onChange={(e) => e.target.value && setReply(e.target.value)}>
            <option value="">Pick an example…</option>{PRESETS.map(([l, r]) => <option key={l} value={r}>{l}</option>)}</select></label>
        </div>
        <textarea data-testid="pg-reply" aria-label="Creator reply" rows={3} className="input w-full mt-3" value={reply} onChange={(e) => setReply(e.target.value)} />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="seg" role="group" aria-label="Reader"><button aria-pressed={mode === "rules"} onClick={() => setMode("rules")} data-testid="pg-rules">Rule reader</button><button aria-pressed={mode === "ai"} onClick={() => setMode("ai")} data-testid="pg-ai">Gemini</button></div>
          <button data-testid="pg-run" className="btn" disabled={busy || !reply.trim() || final} onClick={run}>{busy ? "Reading…" : state ? "Send next reply" : "Send reply"}</button>
          <button data-testid="pg-reset" className="btn-ghost" onClick={reset}>Start over</button>
          {final && <span className="text-sm muted">This invitation is final. Start over to try another.</span>}
        </div>
        {err && <p role="alert" data-testid="pg-error" className="mt-3 text-sm" style={{ color: "var(--danger)" }}>{err}</p>}

        {last && (
          <div className="mt-5 grid gap-3 md:grid-cols-4" data-testid="pg-result">
            <div className="stage on"><div className="text-xs font-bold muted">1 · READ ({last.source === "llm" ? "Gemini" : "rules"})</div><div className="mt-1 text-sm">intent <b data-testid="pg-intent">{last.guarded.intent}</b></div><div className="text-sm">fee <b>{last.guarded.fee ?? "none"}</b></div></div>
            <div className="stage"><div className="text-xs font-bold muted">2 · GUARDS</div><div className="mt-1 text-sm">{last.guarded.fee_quote ? <>quote “{last.guarded.fee_quote}” found</> : "no fee quoted"}</div>{last.guarded.extra_requests.length > 0 && <div className="text-sm">extra: {last.guarded.extra_requests.join(", ")}</div>}{last.guarded.opt_out && <div className="text-sm">opt-out</div>}{last.notes.length > 0 && <div className="text-xs muted mt-1">{last.notes.join(", ")}</div>}</div>
            <div className="stage"><div className="text-xs font-bold muted">3 · DECISION</div><div className="mt-1 text-sm">rule <b data-testid="pg-rule">{last.rule}</b></div><div className="text-sm"><span className={`pill pill-${last.from}`}>{last.from}</span> → <span className={`pill pill-${last.to}`} data-testid="pg-status">{last.to}</span></div></div>
            <div className="stage"><div className="text-xs font-bold muted">4 · EMAIL</div>{last.emails.length ? last.emails.map((m, i) => <div key={i} className="mt-1 text-sm"><b>{m.kind}</b> → {m.to}{m.fee ? ` (${m.fee})` : ""}<div className="text-xs muted">{MAILS[m.kind]}</div></div>) : <div className="mt-1 text-sm muted">none sent</div>}</div>
          </div>
        )}
        {log.length > 1 && <ol className="mt-4 text-xs muted list-decimal pl-5">{log.map((l, i) => <li key={i}>“{l.reply}” → {l.rule} → {l.to}</li>)}</ol>}
      </section>
      <p className="text-sm muted">Want the full rule list? See <Link className="underline" href="/about">Rules</Link>. Ready to run it for real? <Link className="underline" href="/">Upload a roster</Link>.</p>
    </div>
  );
}
