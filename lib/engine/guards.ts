import { extractFeeCandidates, parseFee } from "../fees";
import type { ExtraReq, GuardedClassification, Intent } from "../types";

export interface LlmOutput {
  intent: Intent;
  fee: number | null;
  fee_quote: string | null;
  extra_requests: ExtraReq[];
  extra_request_quote: string | null;
  opt_out: boolean;
  reasoning?: string;
}

export const OPT_OUT_RE = /\b(unsubscribe|stop (emailing|contacting|messaging)|(don'?t|do not) (email|contact|message|mail) me|remove me|take me off|no more emails)\b/i;
export const EXTRA_TERMS_RE = /exclusiv|usage rights?|ad rights|re-?use|repurpos|paid (ads?|media|usage|promotion)|whitelist|boost|licens|perpetual|in perpetuity|raw footage|in (your )?ads|for ads|advance payment|upfront/i;
const CATEGORY_RE: Record<ExtraReq, RegExp> = {
  exclusivity: /exclusiv/i,
  ad_usage: /usage rights?|ad rights|re-?use|repurpos|paid (ads?|media|usage|promotion)|whitelist|boost|licens|perpetual|in perpetuity|in (your )?ads|for ads/i,
  other_terms: /raw footage|advance payment|upfront/i,
};
export const CATEGORIES = Object.keys(CATEGORY_RE) as ExtraReq[];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Remove quoted history: lines starting with ">" and "On ... wrote:" blocks. */
export function stripQuoted(text: string): string {
  let t = text.replace(/\r\n/g, "\n");
  const lines = t.split("\n");
  const gt = lines.findIndex((l) => /^\s*>/.test(l));
  if (gt >= 0) t = lines.slice(0, gt).join("\n");
  const m = t.match(/(^|\n)\s*On [\s\S]{0,300}?wrote:/);
  if (m && m.index !== undefined) t = t.slice(0, m.index);
  const o = t.search(/-{3,}\s*Original Message\s*-{3,}/i);
  if (o >= 0) t = t.slice(0, o);
  return t.trim();
}

export function applyGuards(llm: LlmOutput, reply: string, deliverables: string): { c: GuardedClassification; notes: string[] } {
  const notes: string[] = [];
  let { intent, fee, fee_quote } = llm;
  let extra = [...new Set(llm.extra_requests)] as ExtraReq[];
  let extraQuote = llm.extra_request_quote;
  const text = norm(reply);

  // 1. Number check: the fee must be quoted from the reply, and the quote must parse to that fee.
  if (fee !== null) {
    let ok = !!fee_quote && text.includes(norm(fee_quote)) && parseFee(fee_quote) === fee && fee > 0;
    if (ok && fee_quote) {
      const at = reply.toLowerCase().indexOf(fee_quote.toLowerCase());
      if (at >= 0 && /^\s*(k\s+)?(followers?|subscribers?|views?|reach|likes?|impressions?|%)/i.test(reply.slice(at + fee_quote.length))) ok = false;
    }
    if (!ok) {
      fee = null;
      fee_quote = null;
      notes.push("fee_not_in_text");
      if (intent === "COUNTER") intent = "UNCLEAR";
    }
  } else if (intent === "COUNTER") {
    intent = "UNCLEAR";
    notes.push("counter_without_fee");
  }

  // 2. Several different fees without a clear commitment -> unclear.
  const cands = extractFeeCandidates(reply);
  const distinct = [...new Set(cands.map((c) => c.value))];
  if (distinct.length > 1 && (intent === "COUNTER" || intent === "ACCEPT")) {
    fee = null;
    fee_quote = null;
    intent = "UNCLEAR";
    notes.push("multiple_fees");
  } else if (intent === "ACCEPT" && fee === null && distinct.length === 1) {
    // "yes, 12000 please" labelled as a bare accept: take the number that is in the text.
    fee = distinct[0];
    fee_quote = cands[0].quote;
    intent = "COUNTER";
    notes.push("fee_from_text");
  }

  // 3. Opt-out net.
  let opt_out = llm.opt_out || intent === "OPT_OUT";
  if (OPT_OUT_RE.test(reply) && !opt_out) {
    opt_out = true;
    notes.push("opt_out_net");
  }

  // 4. Extra-terms net: always lean towards escalation.
  if (EXTRA_TERMS_RE.test(reply)) {
    for (const cat of CATEGORIES) {
      const m = reply.match(CATEGORY_RE[cat]);
      if (m && !extra.includes(cat)) {
        extra.push(cat);
        notes.push(`extra_terms_net:${cat}`);
        if (!extraQuote) extraQuote = sentenceAround(reply, m.index ?? 0);
      }
    }
  }

  // 5. Covered by the brief: the deliverables already mention the term.
  const covered = extra.filter((cat) => CATEGORY_RE[cat].test(deliverables) && cat !== "other_terms");
  if (covered.length) {
    extra = extra.filter((c) => !covered.includes(c));
    notes.push(`covered_by_brief:${covered.join(",")}`);
  }
  if (!extra.length) extraQuote = null;
  else if (extraQuote && !text.includes(norm(extraQuote))) extraQuote = sentenceAround(reply, Math.max(0, reply.search(EXTRA_TERMS_RE)));

  return { c: { intent, fee, fee_quote, extra_requests: extra, extra_request_quote: extraQuote, opt_out }, notes };
}

function sentenceAround(text: string, i: number): string {
  const start = Math.max(text.lastIndexOf(".", i - 1), text.lastIndexOf("\n", i - 1), text.lastIndexOf("!", i - 1)) + 1;
  const ends = [".", "\n", "!", "?"].map((c) => text.indexOf(c, i)).filter((n) => n >= 0);
  const end = ends.length ? Math.min(...ends) + 1 : text.length;
  return text.slice(start, end).trim().slice(0, 300);
}
