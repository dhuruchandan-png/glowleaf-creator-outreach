import { FIXTURES } from "../lib/fixtures";

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
let failed = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + extra}`); if (!ok) failed++; };

async function upload(name: string) {
  const fd = new FormData();
  const b = FIXTURES[name]();
  fd.append("file", new File([typeof b === "string" ? b : new Uint8Array(b)], name));
  const r = await fetch(`${BASE}/api/upload`, { method: "POST", body: fd });
  return { status: r.status, body: await r.json() };
}
const get = async (p: string) => (await fetch(`${BASE}${p}`)).json();

async function main() {
  const h = await get("/api/health");
  check("health", h.ok === true, JSON.stringify(h));

  const up = await upload("sample_4_invites.xlsx");
  check("sample upload 201", up.status === 201 && up.body.status === "ACTIVE", JSON.stringify(up.body).slice(0, 300));
  const id = up.body.campaign_id;
  const replies: [string, string][] = [["INV-001", "I can do it for 12000"], ["INV-002", "Not this time"], ["INV-004", "Yes, but I need exclusivity and to reuse it in ads"]];
  for (const [invite_id, body] of replies) {
    const r = await fetch(`${BASE}/api/replies`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invite_id, body, campaign_id: id }) });
    check(`reply ${invite_id}`, r.status === 200, await r.text());
  }
  for (let i = 0; i < 2; i++) await fetch(`${BASE}/api/campaigns/${id}/advance`, { method: "POST" });
  const summary = await (await fetch(`${BASE}/api/campaigns/${id}/summary`)).text();
  check("summary exact", summary === "INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -\nINV-003 | NO_RESPONSE | -\nINV-004 | ESCALATED | -", JSON.stringify(summary));
  const { emails } = await get(`/api/campaigns/${id}/emails`);
  check("one summary email", emails.filter((e: any) => e.kind === "SUMMARY").length === 1);
  check("summary subject", emails.find((e: any) => e.kind === "SUMMARY")?.subject === "Creator outreach summary");
  check("escalation subject", emails.some((e: any) => e.subject === "ESCALATION [INV-004]"));
  check("invite subjects", emails.filter((e: any) => !["SUMMARY", "ESCALATION"].includes(e.kind)).every((e: any) => /^\[INV-[^\]]+\]/.test(e.subject)));

  const invalid = Object.keys(FIXTURES).filter((n) => /^(missing_|unknown_|creator_no|invite_no|duplicate|fee_not|standard_above|empty_|multiple_)/.test(n));
  for (const n of invalid) {
    const r = await upload(n);
    const mails = r.body.campaign_id ? (await get(`/api/campaigns/${r.body.campaign_id}/emails`)).emails : [];
    check(`${n} -> 422, no creator emails`, r.status === 422 && r.body.errors?.length > 0 && mails.every((e: any) => e.kind === "FILE_ERROR"), `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  }
  const txt = await upload("not_excel.txt");
  check("not_excel.txt -> 400 BAD_FILE_TYPE", txt.status === 400 && txt.body.errors[0].code === "BAD_FILE_TYPE");
  const none = await fetch(`${BASE}/api/upload`, { method: "POST", body: new FormData() });
  check("no file -> 400 NO_FILE", none.status === 400 && (await none.json()).errors[0].code === "NO_FILE");
  const empty = await fetch(`${BASE}/api/replies`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invite_id: "INV-001", body: "" }) });
  check("empty reply -> 400", empty.status === 400);
  const unk = await fetch(`${BASE}/api/replies`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invite_id: "INV-999", body: "yes" }) });
  check("unknown invite -> 404", unk.status === 404);
  const bad = await fetch(`${BASE}/api/campaigns/not-a-uuid`);
  check("bad campaign id -> 404 json", bad.status === 404 && (await bad.json()).ok === false);
  console.log(failed ? `\n${failed} FAILED` : "\nall passed");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
