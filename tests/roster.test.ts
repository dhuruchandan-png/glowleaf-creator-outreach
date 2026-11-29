import { describe, expect, it } from "vitest";
import { FIXTURES } from "@/lib/fixtures";
import { parseRoster } from "@/lib/roster";

const parse = (name: string) => parseRoster(FIXTURES[name]() as Buffer, new Date("2026-06-01"));
const codes = (name: string) => [...new Set(parse(name).errors.map((e) => e.code))].sort();

describe("roster validation", () => {
  it("accepts the sample and parses the example row exactly", () => {
    const r = parse("sample_4_invites.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.creators[0]).toMatchObject({ creator_id: "C001", name: "Riya Kapoor", email: "riya.kapoor@example.com", niche: "Skincare", standard_fee: 10000, max_fee: 14000 });
    expect(r.invitations[0]).toMatchObject({ invite_id: "INV-001", creator_id: "C001", campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15", manager_email: "manager@example.com" });
  });
  it("accepts the template and 15-invite file", () => {
    expect(parse("Glowleaf_Input_Template.xlsx").errors).toEqual([]);
    const r = parse("valid_15_invites.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.invitations).toHaveLength(15);
  });
  it("accepts messy headers, fees and dates", () => {
    const r = parse("messy_headers.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.creators.map((c) => [c.standard_fee, c.max_fee])).toEqual([[10000, 14000], [8000, 12000], [15000, 20000]]);
    expect(r.creators[0].email).toBe("riya.kapoor@example.com");
    expect(r.invitations.map((i) => i.post_deadline)).toEqual(["2026-12-15", "2026-12-20", "2026-12-15"]);
    expect(r.warnings.some((w) => w.code === "UNKNOWN_COLUMN")).toBe(true);
  });
  const expected: Record<string, string[]> = {
    "missing_invitations_sheet.xlsx": ["MISSING_SHEET"],
    "missing_creators_sheet.xlsx": ["MISSING_SHEET"],
    "unknown_creator.xlsx": ["INVITE_UNKNOWN_CREATOR"],
    "creator_no_email.xlsx": ["CREATOR_NO_EMAIL"],
    "invite_no_manager_email.xlsx": ["INVITE_NO_MANAGER_EMAIL"],
    "duplicate_invite_id.xlsx": ["INVITE_DUPLICATE_ID"],
    "fee_not_number.xlsx": ["FEE_NOT_NUMBER"],
    "standard_above_max.xlsx": ["FEE_STANDARD_ABOVE_MAX"],
    "missing_column.xlsx": ["MISSING_COLUMN"],
    "empty_invitations.xlsx": ["EMPTY_SHEET"],
    "not_excel.txt": ["BAD_FILE_TYPE"],
  };
  it.each(Object.entries(expected))("%s -> %j", (f, c) => expect(codes(f)).toEqual(expect.arrayContaining(c)));
  it("lists every error, not just the first", () => {
    const r = parse("multiple_errors.xlsx");
    const c = new Set(r.errors.map((e) => e.code));
    for (const code of ["CREATOR_NO_EMAIL", "FEE_STANDARD_ABOVE_MAX", "CREATOR_BAD_EMAIL", "FEE_NOT_NUMBER", "INVITE_NO_MANAGER_EMAIL", "INVITE_UNKNOWN_CREATOR", "INVITE_DUPLICATE_ID", "INVITE_BAD_MANAGER_EMAIL", "INVITE_MISSING_FIELD"]) expect(c.has(code)).toBe(true);
    expect(r.errors.every((e) => e.message.length > 10)).toBe(true);
  });
  it("phrases the unknown-creator error plainly", () => {
    expect(parse("unknown_creator.xlsx").errors[0].message).toBe("Invitations row 5 (INV-004): creator C009 is not on the Creators sheet.");
  });
});

import { FIXTURE_INFO } from "@/lib/fixtures";
describe("every listed test file behaves as documented", () => {
  it.each(FIXTURE_INFO.map((f) => [f.name, f.expect] as const))("%s -> %s", (name, expect_) => {
    const r = parse(name);
    if (expect_ === "accepted") expect(r.errors).toEqual([]);
    else expect(r.errors.length).toBeGreaterThan(0);
    if (expect_ === "bad_file") expect(r.errors[0].code).toBe("BAD_FILE_TYPE");
  });
});
