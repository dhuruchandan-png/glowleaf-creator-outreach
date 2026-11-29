import * as XLSX from "xlsx";

const CH = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const IH = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
type Cell = string | number | Date | null;

export function book(sheets: Record<string, Cell[][]>): Buffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), name);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx", cellDates: true }) as Buffer;
}

const MGR = "manager@example.com";
const C: Cell[][] = [
  ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ["C002", "Aarav Mehta", "aarav.mehta@example.com", "Wellness", 8000, 12000],
  ["C003", "Sana Iyer", "sana.iyer@example.com", "Beauty", 15000, 20000],
  ["C004", "Kabir Shah", "kabir.shah@example.com", "Lifestyle", 12000, 16000],
];
const inv = (n: number, c: string, mgr: Cell = MGR): Cell[] => [`INV-${String(n).padStart(3, "0")}`, c, "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", mgr];
const I: Cell[][] = C.map((r, i) => inv(i + 1, r[0] as string));

const make = (c: Cell[][], i: Cell[][]) => book({ Creators: [CH, ...c], Invitations: [IH, ...i] });

function fifteen() {
  const names = ["Anaya Rao", "Dev Malhotra", "Ishita Jain", "Rohan Das", "Meera Nair", "Kiran Patel", "Tara Singh", "Vikram Joshi", "Neha Gupta", "Arjun Reddy", "Pooja Bhat", "Sameer Khan", "Diya Sharma", "Yash Verma", "Zoya Ali"];
  const c = names.map((n, k) => {
    const std = 6000 + (k % 5) * 2000;
    return [`C${String(k + 101)}`, n, `${n.toLowerCase().replace(/ /g, ".")}@example.com`, ["Skincare", "Beauty", "Wellness"][k % 3], std, std + 3000 + (k % 3) * 1000] as Cell[];
  });
  return make(c, c.map((r, k) => inv(k + 1, r[0] as string)));
}

export const FIXTURES: Record<string, () => Buffer | string> = {
  "Glowleaf_Input_Template.xlsx": () => book({ Creators: [CH, C[0]], Invitations: [IH, I[0]] }),
  "sample_4_invites.xlsx": () => make(C, I),
  "valid_15_invites.xlsx": fifteen,
  "missing_invitations_sheet.xlsx": () => book({ Creators: [CH, ...C] }),
  "missing_creators_sheet.xlsx": () => book({ Invitations: [IH, ...I] }),
  "unknown_creator.xlsx": () => make(C, [...I.slice(0, 3), inv(4, "C009")]),
  "creator_no_email.xlsx": () => make(C.map((r, k) => (k === 1 ? [r[0], r[1], "", r[3], r[4], r[5]] : r)), I),
  "invite_no_manager_email.xlsx": () => make(C, [...I.slice(0, 2), inv(3, "C003", ""), I[3]]),
  "duplicate_invite_id.xlsx": () => make(C, [I[0], [I[0][0], "C002", ...I[1].slice(2)], I[2], I[3]]),
  "fee_not_number.xlsx": () => make(C.map((r, k) => (k === 0 ? [r[0], r[1], r[2], r[3], "ten thousand-ish", r[5]] : r)), I),
  "standard_above_max.xlsx": () => make(C.map((r, k) => (k === 2 ? [r[0], r[1], r[2], r[3], 25000, 20000] : r)), I),
  "missing_column.xlsx": () => book({ Creators: [CH.filter((h) => h !== "max_fee"), ...C.map((r) => r.slice(0, 5))], Invitations: [IH, ...I] }),
  "empty_invitations.xlsx": () => book({ Creators: [CH, ...C], Invitations: [IH] }),
  "multiple_errors.xlsx": () =>
    make(
      [C[0], [C[1][0], C[1][1], "", C[1][3], C[1][4], C[1][5]], [C[2][0], C[2][1], C[2][2], C[2][3], 25000, 20000], [C[3][0], C[3][1], "not-an-email", C[3][3], "abc", C[3][5]]],
      [inv(1, "C001"), inv(2, "C002", ""), inv(3, "C999"), [I[0][0], "C004", "", "", "", "bad"]],
    ),
  "messy_headers.xlsx": () =>
    book({
      " creators ": [
        ["Max-Fee", " Creator ID", "NAME", "Email ", "Standard Fee", "Niche", "Notes"],
        ["₹14,000", "c001", "Riya Kapoor", "Riya.Kapoor@Example.com", "₹10,000", "Skincare", "extra"],
        ["Rs. 12000", "C002", "Aarav Mehta", "aarav.mehta@example.com", "INR 8000", "Wellness", ""],
        ["20k", "C003", "Sana Iyer", "sana.iyer@example.com", "15k", "Beauty", ""],
      ],
      INVITATIONS: [
        ["Manager Email", "Post-Deadline", "Deliverables", "Campaign", "Creator_ID", "Invite ID"],
        [MGR, new Date(Date.UTC(2026, 11, 15, 12)), "1 Reel and 2 Stories", "Glow Serum Launch", "C001", "INV-001"],
        [MGR, "2026-12-20", "2 Reels", "Glow Serum Launch", "C002", "INV-002"],
        [MGR, 46371, "1 Reel", "Glow Serum Launch", "C003", "INV-003"],
      ],
    }),
  "not_excel.txt": () => "creator_id,name\nC001,Riya\n",
};

export const FIXTURE_INFO: { name: string; label: string; expect: "accepted" | "rejected" | "bad_file"; note: string }[] = [
  { name: "sample_4_invites.xlsx", label: "Sample: 4 invites (demo file)", expect: "accepted", note: "Accepted: 4 invitations, 4 INVITE emails." },
  { name: "valid_15_invites.xlsx", label: "Valid: 15 invites", expect: "accepted", note: "Accepted: 15 invitations with mixed fees." },
  { name: "messy_headers.xlsx", label: "Messy headers, ₹ fees, Excel dates", expect: "accepted", note: "Accepted: headers, fee formats and dates are normalised." },
  { name: "Glowleaf_Input_Template.xlsx", label: "The blank template (1 example row)", expect: "accepted", note: "Accepted: one invitation." },
  { name: "missing_invitations_sheet.xlsx", label: "Missing Invitations sheet", expect: "rejected", note: "Rejected: MISSING_SHEET. Nothing sent to creators." },
  { name: "missing_creators_sheet.xlsx", label: "Missing Creators sheet", expect: "rejected", note: "Rejected: MISSING_SHEET. Nothing sent to creators." },
  { name: "unknown_creator.xlsx", label: "Invitation for unknown creator", expect: "rejected", note: "Rejected: INVITE_UNKNOWN_CREATOR." },
  { name: "creator_no_email.xlsx", label: "Creator with no email", expect: "rejected", note: "Rejected: CREATOR_NO_EMAIL." },
  { name: "invite_no_manager_email.xlsx", label: "Invitation with no manager email", expect: "rejected", note: "Rejected: INVITE_NO_MANAGER_EMAIL." },
  { name: "duplicate_invite_id.xlsx", label: "Duplicate invite ID", expect: "rejected", note: "Rejected: INVITE_DUPLICATE_ID." },
  { name: "fee_not_number.xlsx", label: "Fee is not a number", expect: "rejected", note: "Rejected: FEE_NOT_NUMBER." },
  { name: "standard_above_max.xlsx", label: "Standard fee above max", expect: "rejected", note: "Rejected: FEE_STANDARD_ABOVE_MAX." },
  { name: "missing_column.xlsx", label: "Missing max_fee column", expect: "rejected", note: "Rejected: MISSING_COLUMN." },
  { name: "empty_invitations.xlsx", label: "Empty Invitations sheet", expect: "rejected", note: "Rejected: EMPTY_SHEET." },
  { name: "multiple_errors.xlsx", label: "Many errors at once", expect: "rejected", note: "Rejected: every error is listed, not just the first." },
  { name: "not_excel.txt", label: "Not an Excel file (.txt)", expect: "bad_file", note: "Refused with 400 BAD_FILE_TYPE; no campaign is created." },
];
