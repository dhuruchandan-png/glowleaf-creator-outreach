import { describe, expect, it } from "vitest";
import { checkEmail, expectedSubject, renderSample, SAMPLE, SPEC_KINDS } from "@/lib/email/spec";
import { renderCreatorEmail, renderEscalation, renderFileError, renderSummary, fileErrorSubject, firstName, inr, niceDate } from "@/lib/email/templates";

describe("the wording itself", () => {
  it("invite reads like a short note", () => {
    expect(renderSample("INVITE").text).toBe(
      "Hi Riya,\n\n" +
      "Glowleaf is lining up creators for the Glow Serum Launch, and we'd like you to make 1 Reel and 2 Stories for it, posted by 15 December 2026. We're offering ₹10,000. Reply yes to confirm, or tell us your fee.\n\n" +
      "Best,\nGlowleaf Partnerships");
  });
  it("confirmation and counter", () => {
    expect(renderSample("CONFIRM").text).toBe("Hi Riya,\n\nThat's confirmed, thanks. ₹12,000 for 1 Reel and 2 Stories on the Glow Serum Launch, posted by 15 December 2026. Our brand manager will be in touch with the next steps.\n\nBest,\nGlowleaf Partnerships");
    expect(renderSample("COUNTER_MAX").text).toBe("Hi Riya,\n\nThanks for coming back to us. The most we can offer for this campaign is ₹14,000. Reply yes to confirm.\n\nBest,\nGlowleaf Partnerships");
  });
  it("escalation is three short lines, the quote untouched, and makes no assumption about the creator's gender", () => {
    const t = renderSample("ESCALATION").text;
    expect(t).toBe('Riya Kapoor <riya.kapoor@example.com> replied on INV-001 (Glow Serum Launch, 1 Reel and 2 Stories) asking about exclusivity and using the content in ads.\n\nThey wrote: "Yes, but I need exclusivity and to reuse it in ads"\n\nThe current offer is ₹10,000 and the approved maximum is ₹14,000. The system has not agreed to or refused this. Please reply to the creator directly.');
    expect(t).not.toMatch(/\b(she|he|her|his|him)\b/i);
  });
  it("greets by first name and formats dates the way a person writes them", () => {
    expect(["Riya Kapoor", "Dr Mehta", "RIYA KAPOOR", "meera", "", "  Ana  Maria "].map(firstName)).toEqual(["Riya", "Dr Mehta", "Riya", "meera", "there", "Ana"]);
    expect(niceDate("2026-12-05")).toBe("5 December 2026");
    expect(niceDate("2026-02-30")).toBe("2026-02-30"); // not a real date: left exactly as the file gave it
    expect(niceDate("next Friday")).toBe("next Friday");
  });
});

describe("every email meets the brief and the copy rules", () => {
  for (const kind of SPEC_KINDS) {
    it(kind, () => {
      const failed = checkEmail(kind, renderSample(kind)).filter((c) => !c.ok).map((c) => c.label);
      expect(failed).toEqual([]);
    });
  }
});

describe("subjects", () => {
  it("match the brief exactly for the sample invitation", () => {
    expect(renderSample("INVITE").subject).toBe("[INV-001] Collaboration invite: Glow Serum Launch");
    expect(renderSample("CONFIRM").subject).toBe("[INV-001] Confirmed: Glow Serum Launch at ₹12,000");
    expect(renderSample("COUNTER_MAX").subject).toBe("[INV-001] Re: Glow Serum Launch — our best offer");
    expect(renderSample("CLARIFY").subject).toBe("[INV-001] Re: Glow Serum Launch — quick check");
    expect(renderSample("REMINDER").subject).toBe("[INV-001] Reminder: Glow Serum Launch collaboration");
    expect(renderEscalation({ ...SAMPLE }, {}).subject).toBe("ESCALATION [INV-001]");
    expect(renderSummary([]).subject).toBe("Creator outreach summary");
    expect(expectedSubject("POLITE_NO", SAMPLE)).toBe("[INV-001] Re: Glow Serum Launch");
  });
  it("file-error subject names up to three invites then +N, or [ROSTER]", () => {
    expect(fileErrorSubject([])).toBe("[ROSTER] Roster file rejected — nothing was sent to creators");
    expect(fileErrorSubject(["INV-1", "INV-1", "INV-2"])).toBe("[INV-1, INV-2] Roster file rejected — nothing was sent to creators");
    expect(fileErrorSubject(["A", "B", "C", "D", "E"])).toBe("[A, B, C, +2] Roster file rejected — nothing was sent to creators");
  });
});

describe("safety", () => {
  it("never prints a creator-facing fee above max_fee, for any range", () => {
    for (let std = 1000; std <= 30000; std += 1750) for (const extra of [0, 500, 4000]) {
      const c = { ...SAMPLE, standard_fee: std, max_fee: std + extra, current_offer: std };
      for (const k of ["INVITE", "COUNTER_MAX", "POLITE_NO", "CLARIFY", "REMINDER"] as const) {
        const amounts = [...renderCreatorEmail(k, c).text.matchAll(/₹([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, "")));
        expect(amounts.every((n) => n <= c.max_fee)).toBe(true);
      }
    }
  });
  it("escapes file-supplied text in the HTML version", () => {
    const r = renderCreatorEmail("INVITE", { ...SAMPLE, name: "<img src=x onerror=alert(1)>", campaign: `A "B" & C`, deliverables: "<script>x</script>" });
    expect(r.html).not.toMatch(/<img|<script/);
    expect(r.html).toContain("&lt;img");
    expect(r.html).toContain("A &quot;B&quot; &amp; C");
  });
  it("lists every file error, in text and HTML", () => {
    const r = renderFileError([{ message: "one <b>" }, { message: "two" }], ["INV-9"]);
    expect(r.text).toContain("1. one <b>\n2. two");
    expect(r.html).toContain("<li>one &lt;b&gt;</li><li>two</li>");
  });
  it("summary body is the lines and nothing else", () => {
    expect(renderSummary(["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -"]).text).toBe("INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -");
  });
  it("formats rupees the Indian way", () => { expect(inr(1250000)).toBe("₹12,50,000"); });
});
