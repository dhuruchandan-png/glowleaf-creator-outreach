const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

function small(words: string[]): number | null {
  if (!words.length) return null;
  let n = 0;
  for (const w of words) {
    if (w in UNITS) n += UNITS[w];
    else if (w in TENS) n += TENS[w];
    else return null;
  }
  return n;
}

// "twelve thousand", "twenty five thousand", "ten thousand five hundred" (up to 99 thousand)
function wordsToNumber(s: string): number | null {
  const w = s.replace(/-/g, " ").split(/\s+/).filter((x) => x && x !== "and");
  if (!w.length) return null;
  const ti = w.indexOf("thousand");
  let total = 0;
  let rest = w;
  if (ti >= 0) {
    const t = small(w.slice(0, ti));
    if (t === null || t < 1 || t > 99) return null;
    total = t * 1000;
    rest = w.slice(ti + 1);
  }
  const hi = rest.indexOf("hundred");
  if (hi >= 0) {
    const h = small(rest.slice(0, hi));
    if (h === null || h < 1 || h > 9) return null;
    total += h * 100;
    rest = rest.slice(hi + 1);
  }
  if (rest.length) {
    const r = small(rest);
    if (r === null) return null;
    total += r;
  }
  return total > 0 || w.includes("zero") ? total : null;
}

const MULT: Record<string, number> = { k: 1e3, thousand: 1e3, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, m: 1e6, million: 1e6 };

/** Parse a money string into integer rupees, or null. */
export function parseFee(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input) : null;
  let s = input.toLowerCase().trim();
  s = s.replace(/₹|\brs\.?|\binr\b|\brupees?\b|\/-/g, " ").replace(/,/g, "").replace(/\s+/g, " ").trim();
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l|million|m)?$/);
  if (m) return Math.round(parseFloat(m[1]) * (m[2] ? MULT[m[2]] : 1));
  return wordsToNumber(s);
}

export interface FeeCandidate { value: number; quote: string; index: number }

const AUDIENCE_AFTER = /^\s*(k\s+|m\s+)?(followers?|subs?|subscribers?|views?|reach|likes?|impressions?|fans|people|engagement|%|percent|per\s*cent)/i;
const RIVAL_BEFORE = /(another|other|different|rival|competitor|a|one)\s+(brand|company|client|agency)|offered|offering|offer(s)?\s+(of|from)|paying me|pays me|they pay|quoted|is giving|has given/i;
const NUM = /(₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(\/-|k\b|lakhs?\b|lacs?\b|l\b)?/gi;

/** Money amounts mentioned in free text, minus audience metrics, dates and rival offers. */
export function extractFeeCandidates(text: string): FeeCandidate[] {
  const out: FeeCandidate[] = [];
  for (const m of text.matchAll(NUM)) {
    const idx = m.index ?? 0;
    const cur = !!m[1];
    const suffix = (m[3] || "").toLowerCase();
    const raw = m[2].replace(/,/g, "");
    if (/[a-z]/i.test(text[idx - 1] ?? "") ) continue; // part of a word like "q4"
    const base = parseFloat(raw);
    if (!Number.isFinite(base)) continue;
    const mult = suffix && suffix !== "/-" ? MULT[suffix.replace(/s$/, "")] ?? MULT[suffix] : 1;
    const value = Math.round(base * mult);
    const quote = m[0].trim();
    const after = text.slice(idx + m[0].length);
    if (AUDIENCE_AFTER.test(after) || /^\s*%/.test(after)) continue;
    const explicit = cur || !!suffix;
    if (!explicit && value < 1000) continue;
    if (!explicit && value >= 1990 && value <= 2100) continue; // a year
    if (value <= 0) continue;
    // Only the clause this number sits in counts: "another brand offered 25000 but I'd do 15000" keeps 15000.
    const clause = text.slice(Math.max(0, idx - 40), idx).split(/[.;,!?]|\b(?:but|however|though|although|yet)\b/i).pop() ?? "";
    if (RIVAL_BEFORE.test(clause)) continue;
    out.push({ value, quote, index: idx });
  }
  return out;
}
