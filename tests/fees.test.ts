import { describe, expect, it } from "vitest";
import { extractFeeCandidates, parseFee } from "@/lib/fees";

describe("parseFee", () => {
  const cases: [string, number][] = [
    ["₹12,000", 12000], ["12k", 12000], ["12.5k", 12500], ["Rs 12000/-", 12000], ["1.2 lakh", 120000], ["1.2L", 120000],
    ["twelve thousand", 12000], ["twenty five thousand", 25000], ["ninety nine thousand", 99000], ["10,000", 10000],
    ["Rs. 10000", 10000], ["INR 10000", 10000], ["10000", 10000],
  ];
  it.each(cases)("%s -> %d", (s, n) => expect(parseFee(s)).toBe(n));
  it("rejects junk", () => {
    expect(parseFee("abc")).toBeNull();
    expect(parseFee("50k followers")).toBeNull();
    expect(parseFee("")).toBeNull();
  });
});

describe("extractFeeCandidates", () => {
  it("ignores audience metrics, percentages, years and rival offers", () => {
    expect(extractFeeCandidates("I have 50k followers")).toEqual([]);
    expect(extractFeeCandidates("100% upfront please")).toEqual([]);
    expect(extractFeeCandidates("post by 15 Dec 2026")).toEqual([]);
    expect(extractFeeCandidates("Still need 18000, another brand offered 20k").map((c) => c.value)).toEqual([18000]);
  });
  it("finds real fees", () => {
    expect(extractFeeCandidates("I can do it for 12000").map((c) => c.value)).toEqual([12000]);
    expect(extractFeeCandidates("₹14,000 works").map((c) => c.value)).toEqual([14000]);
  });
});
