"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface Err { code?: string; message: string }
interface Camp { id: string; created_at: string; file_name: string; status: string; invitations: number; error_count: number }

export default function Home() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState<Err[] | null>(null);
  const [notified, setNotified] = useState<string[]>([]);
  const [camps, setCamps] = useState<Camp[] | null>(null);
  const [loadErr, setLoadErr] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/campaigns");
      setCamps((await r.json()).campaigns ?? []);
    } catch { setLoadErr("Could not load recent campaigns."); }
  }, []);
  useEffect(() => { load(); }, [load]);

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
    } catch {
      setErrors([{ message: "Could not reach the server. Nothing was sent." }]);
    } finally { setBusy(false); }
  }
  async function trySample() {
    const blob = await (await fetch("/api/sample")).blob();
    await send(new File([blob], "sample_4_invites.xlsx"));
  }

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-3xl font-bold tracking-tight">Glowleaf Creator Outreach</h1>
        <p className="mt-2 text-[var(--muted)] max-w-2xl">Upload a creator roster. We invite every creator, handle replies inside the approved fee range, escalate anything else to you, and send one summary email within 2 hours.</p>
      </section>
      <section className="card p-5" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}>
        <div className={`border-2 border-dashed rounded-lg p-6 text-center ${drag ? "bg-[#efe6d2]" : ""}`} style={{ borderColor: "var(--ink)" }}>
          <p className="font-semibold">Drag and drop your .xlsx here, or choose a file</p>
          <input data-testid="upload-input" type="file" accept=".xlsx,.xls" className="mt-3 text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {file && <p className="mt-2 text-sm text-[var(--muted)]">Selected: {file.name}</p>}
        </div>
        <div className="mt-4 flex flex-wrap gap-3 items-center">
          <button data-testid="upload-submit" className="btn" disabled={!file || busy} onClick={() => file && send(file)}>{busy ? "Uploading…" : "Upload and send invites"}</button>
          <button data-testid="try-sample" className="btn-ghost" disabled={busy} onClick={trySample}>Try the sample file</button>
          <a data-testid="download-template" className="text-sm underline" href="/api/template">Download template</a>
        </div>
      </section>
      {errors && (
        <section data-testid="upload-errors" role="alert" className="rounded-lg border-2 p-5" style={{ borderColor: "var(--warn)", background: "#fdecea" }}>
          <h2 className="font-bold" style={{ color: "var(--warn)" }}>The file was rejected</h2>
          <ul className="mt-2 list-disc pl-5 text-sm space-y-1">{errors.map((e, i) => <li key={i}>{e.message}</li>)}</ul>
          <p className="mt-3 font-bold">Nothing was sent to creators.</p>
          {notified.length > 0 && <p className="text-sm mt-1">Managers notified: {notified.join(", ")}</p>}
          <p className="text-sm mt-1">Fix the file and upload it again.</p>
        </section>
      )}
      <section>
        <h2 className="font-bold mb-2">Recent campaigns</h2>
        <div className="card overflow-x-auto">
          <table className="w-full" data-testid="campaigns-table">
            <thead><tr><th>Uploaded</th><th>File</th><th>Status</th><th>Invitations</th></tr></thead>
            <tbody>
              {camps?.map((c) => (
                <tr key={c.id}>
                  <td>{new Date(c.created_at).toLocaleString()}</td>
                  <td>{c.status === "REJECTED" ? c.file_name : <Link className="underline" href={`/campaigns/${c.id}`}>{c.file_name}</Link>}</td>
                  <td><span className={`pill pill-${c.status}`}>{c.status}</span></td>
                  <td>{c.status === "REJECTED" ? `${c.error_count} errors` : c.invitations}</td>
                </tr>
              ))}
              {camps && !camps.length && <tr><td colSpan={4} className="text-[var(--muted)]">No campaigns yet. Try the sample file.</td></tr>}
              {!camps && <tr><td colSpan={4} className="text-[var(--muted)]">{loadErr || "Loading…"}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
