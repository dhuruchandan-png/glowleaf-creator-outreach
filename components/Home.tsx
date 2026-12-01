"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePrefs } from "@/lib/prefs";

interface Err { code?: string; message: string }
interface Camp { id: string; created_at: string; file_name: string; status: string; invitations: number; error_count: number }

const STEPS = [
  { n: "1", t: "Upload the roster", d: "One Excel file with Creators and Invitations sheets. Every problem is listed at once." },
  { n: "2", t: "We invite and negotiate", d: "Code applies your fee range. AI only reads replies. Anything outside the brief comes to you." },
  { n: "3", t: "One summary, within 2 hours", d: "Every creator confirmed or clearly accounted for, in a single email." },
];

export default function Home() {
  const router = useRouter();
  const { prefs } = usePrefs();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState<Err[] | null>(null);
  const [notified, setNotified] = useState<string[]>([]);
  const [camps, setCamps] = useState<Camp[] | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [fixtures, setFixtures] = useState<{ name: string; label: string; expect: string; note: string }[]>([]);
  const [fixture, setFixture] = useState("sample_4_invites.xlsx");
  const [filter, setFilter] = useState("ALL");
  const [sort, setSort] = useState("newest");
  useEffect(() => { setSort(prefs.sort); }, [prefs.sort]);

  const load = useCallback(async () => {
    try { setCamps((await (await fetch("/api/campaigns")).json()).campaigns ?? []); }
    catch { setLoadErr("Could not load recent campaigns."); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { fetch("/api/fixtures").then((r) => r.json()).then((j) => setFixtures(j.fixtures ?? [])).catch(() => setFixtures([])); }, []);

  async function send(f: File) {
    setBusy(true); setErrors(null); setNotified([]);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const body = await res.json().catch(() => null);
      if (res.status === 201 && body?.campaign_id) { router.push(`/campaigns/${body.campaign_id}`); return; }
      setErrors(body?.errors ?? [{ message: body?.error ?? "Upload failed." }]);
      setNotified(body?.notified ?? []);
      load();
    } catch { setErrors([{ message: "Could not reach the server. Nothing was sent." }]); }
    finally { setBusy(false); }
  }
  async function runFixture(name: string) {
    try {
      const blob = await (await fetch(`/api/fixtures/${encodeURIComponent(name)}`)).blob();
      await send(new File([blob], name));
    } catch { setErrors([{ message: "Could not load that test file." }]); }
  }
  const trySample = () => runFixture("sample_4_invites.xlsx");
  const chosen = fixtures.find((f) => f.name === fixture);

  const stats = useMemo(() => {
    const c = camps ?? [];
    return [
      { k: "Campaigns", v: c.length },
      { k: "Active", v: c.filter((x) => x.status === "ACTIVE").length },
      { k: "Complete", v: c.filter((x) => x.status === "COMPLETE").length },
      { k: "Rejected files", v: c.filter((x) => x.status === "REJECTED").length },
    ];
  }, [camps]);
  const shown = useMemo(() => {
    const list = (camps ?? []).filter((c) => filter === "ALL" || c.status === filter);
    const by: Record<string, (a: Camp, b: Camp) => number> = {
      newest: (a, b) => +new Date(b.created_at) - +new Date(a.created_at),
      oldest: (a, b) => +new Date(a.created_at) - +new Date(b.created_at),
      name: (a, b) => a.file_name.localeCompare(b.file_name),
      size: (a, b) => b.invitations - a.invitations,
    };
    return [...list].sort(by[sort]);
  }, [camps, filter, sort]);

  return (
    <div className="space-y-8 fade-in">
      <section className="hero p-8 md:p-10">
        <p className="text-xs font-bold uppercase tracking-widest muted">Glowleaf · Mumbai</p>
        <h1 className="mt-2 text-4xl md:text-5xl font-extrabold tracking-tight">Glowleaf Creator Outreach</h1>
        <p className="mt-3 max-w-2xl text-base md:text-lg" style={{ color: "color-mix(in srgb, var(--ink) 75%, transparent)" }}>Upload a creator roster. We invite every creator, handle replies inside the approved fee range, escalate anything else to you, and send one summary email within 2 hours.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button data-testid="try-sample" className="btn" disabled={busy} onClick={trySample}>✨ Try the sample file</button>
          <a data-testid="download-template" className="btn-ghost inline-flex items-center" href="/api/template">⬇ Download template</a>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {STEPS.map((s) => (
          <div key={s.n} className="card p-5">
            <span className="avatar">{s.n}</span>
            <h3 className="mt-3 font-bold">{s.t}</h3>
            <p className="mt-1 text-sm muted">{s.d}</p>
          </div>
        ))}
      </section>

      <section className="card p-6" data-testid="test-files">
        <h2 className="font-bold text-lg">Run a test file</h2>
        <p className="text-sm muted">Pick any prepared file and run it through the real upload pipeline.</p>
        <div className="mt-3 flex flex-wrap gap-3 items-center">
          <select data-testid="fixture-select" aria-label="Test file" className="select min-w-[18rem]" value={fixture} onChange={(e) => setFixture(e.target.value)}>
            <optgroup label="Valid files">{fixtures.filter((f) => f.expect === "accepted").map((f) => <option key={f.name} value={f.name}>{f.label}</option>)}</optgroup>
            <optgroup label="Files that must be rejected">{fixtures.filter((f) => f.expect !== "accepted").map((f) => <option key={f.name} value={f.name}>{f.label}</option>)}</optgroup>
          </select>
          <button data-testid="fixture-run" className="btn" disabled={busy || !chosen} onClick={() => runFixture(fixture)}>Run test file</button>
          <a className="text-sm underline" href={`/api/fixtures/${encodeURIComponent(fixture)}`}>Download</a>
        </div>
        {chosen && <p data-testid="fixture-note" className="mt-2 text-sm"><b>Expected:</b> {chosen.note}</p>}
      </section>

      <section className="card p-6" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}>
        <h2 className="font-bold text-lg">Upload your roster</h2>
        <div className="mt-3 rounded-2xl p-8 text-center transition-colors" style={{ border: "2px dashed var(--line)", background: drag ? "color-mix(in srgb, var(--accent) 10%, transparent)" : "transparent", borderColor: drag ? "var(--accent)" : "var(--line)" }}>
          <p className="text-3xl">📄</p>
          <p className="mt-1 font-semibold">Drag and drop your .xlsx here, or choose a file</p>
          <p className="text-xs muted mt-1">.xlsx or .xls · up to 5 MB · up to 500 invitations</p>
          <input data-testid="upload-input" type="file" accept=".xlsx,.xls" className="mt-4 text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {file && <p className="mt-2 text-sm"><b>{file.name}</b> <span className="muted">· {(file.size / 1024).toFixed(1)} KB</span></p>}
        </div>
        <div className="mt-4 flex flex-wrap gap-3 items-center">
          <button data-testid="upload-submit" className="btn" disabled={!file || busy} onClick={() => file && send(file)}>{busy ? "Uploading…" : "Upload and send invites"}</button>
          <span className="text-xs muted">Nothing is sent unless the whole file is valid.</span>
        </div>
      </section>

      {errors && (
        <section data-testid="upload-errors" role="alert" className="rounded-2xl p-6 fade-in" style={{ border: "1px solid var(--danger)", background: "var(--danger-bg)", color: "var(--ink)" }}>
          <h2 className="font-bold text-lg" style={{ color: "var(--danger)" }}>The file was rejected</h2>
          <ul className="mt-3 list-disc pl-5 text-sm space-y-1">{errors.map((e, i) => <li key={i}>{e.message}</li>)}</ul>
          <p className="mt-4 font-bold">Nothing was sent to creators.</p>
          {notified.length > 0 && <p className="text-sm mt-1">Managers notified: {notified.join(", ")}</p>}
          <p className="text-sm mt-1">Fix the file and upload it again.</p>
        </section>
      )}

      <section>
        <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
          {stats.map((s) => <div key={s.k} className="card p-4"><div className="text-3xl font-extrabold">{s.v}</div><div className="text-xs uppercase tracking-wider muted">{s.k}</div></div>)}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-lg">Recent campaigns</h2>
          <div className="flex gap-2">
            <select data-testid="filter-status" aria-label="Filter by status" className="select" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="COMPLETE">Complete</option><option value="REJECTED">Rejected</option>
            </select>
            <select data-testid="sort-campaigns" aria-label="Sort" className="select" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">File name</option><option value="size">Most invitations</option>
            </select>
          </div>
        </div>
        <div className="card mt-3 overflow-x-auto">
          <table className="w-full" data-testid="campaigns-table">
            <thead><tr><th>Uploaded</th><th>File</th><th>Status</th><th>Invitations</th></tr></thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="row">
                  <td className="muted">{new Date(c.created_at).toLocaleString()}</td>
                  <td className="font-semibold">{c.status === "REJECTED" ? c.file_name : <Link className="underline underline-offset-2" href={`/campaigns/${c.id}`}>{c.file_name}</Link>}</td>
                  <td><span className={`pill pill-${c.status}`}>{c.status}</span></td>
                  <td>{c.status === "REJECTED" ? `${c.error_count} errors` : c.invitations}</td>
                </tr>
              ))}
              {camps && !shown.length && <tr><td colSpan={4} className="muted">Nothing here yet. Try the sample file.</td></tr>}
              {!camps && <tr><td colSpan={4} className="muted">{loadErr || "Loading…"}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
