// Usage: tsx scripts/trials.ts <BASE_URL> [count=600] [rules|ai]
// Runs seeded negotiation trials against a live deployment's /api/explain (nothing is stored, no email is sent).
import { makeTrials, runTrial, TRIAL_KINDS, type Step } from "../lib/trials";

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const COUNT = Number(process.argv[3] || 600);
const MODE = process.argv[4] === "ai" ? "ai" : "rules";

const step: Step = async (reply, state, roster) => {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${BASE}/api/explain`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reply, standard_fee: roster.standard_fee, max_fee: roster.max_fee, deliverables: roster.deliverables, mode: MODE, state }), signal: AbortSignal.timeout(30000) });
    if (r.ok) { const j = await r.json(); return { guarded: j.guarded, rule: j.rule, state: j.state, emails: j.emails }; }
    if (attempt >= 2 || r.status < 500 && r.status !== 429) throw new Error(`HTTP ${r.status} ${await r.text()}`);
    await new Promise((res) => setTimeout(res, 500 * (attempt + 1)));
  }
};

async function main() {
  const trials = makeTrials(COUNT);
  const t0 = Date.now();
  const results: Awaited<ReturnType<typeof runTrial>>[] = [];
  const queue = [...trials];
  await Promise.all(Array.from({ length: MODE === "ai" ? 4 : 10 }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      try { results.push(await runTrial(t, step)); }
      catch (e) { results.push({ trial: t, final: null as never, creatorEmails: [], failures: [`request failed: ${e instanceof Error ? e.message : e}`] }); }
    }
  }));
  const bad = results.filter((r) => r.failures.length);
  console.log(`${BASE}  mode=${MODE}  ${results.length} trials in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  for (const k of TRIAL_KINDS) { const rs = results.filter((r) => r.trial.kind === k); console.log(`  ${rs.every((r) => !r.failures.length) ? "PASS" : "FAIL"}  ${k.padEnd(24)} ${rs.filter((r) => !r.failures.length).length}/${rs.length}`); }
  const over = results.filter((r) => r.final && r.final.agreed_fee !== null && r.final.agreed_fee > r.trial.roster.max_fee).length;
  console.log(`deals above max_fee: ${over}`);
  bad.slice(0, 15).forEach((r) => console.log(`  #${r.trial.n} ${r.trial.kind} ${JSON.stringify(r.trial.replies)} -> ${r.failures.join("; ")}`));
  console.log(bad.length ? `\n${bad.length}/${results.length} FAILED` : `\nall ${results.length} trials passed`);
  process.exit(bad.length || over ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
