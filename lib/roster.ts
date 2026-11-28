import * as XLSX from "xlsx";
import { parseFee } from "./fees";
import type { RosterError, RosterWarning } from "./types";

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_INVITES = 500;
const CREATOR_COLS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const INVITE_COLS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

export interface ParsedCreator { row: number; creator_id: string; name: string; email: string; niche: string; standard_fee: number; max_fee: number }
export interface ParsedInvite { row: number; invite_id: string; creator_id: string; campaign: string; deliverables: string; post_deadline: string; manager_email: string }
export interface ParsedRoster {
  creators: ParsedCreator[];
  invitations: ParsedInvite[];
  errors: RosterError[];
  warnings: RosterWarning[];
  managerEmails: string[];
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export function normaliseDeadline(v: unknown): { text: string; parsed: boolean } {
  if (v instanceof Date && !isNaN(+v)) return { text: v.toISOString().slice(0, 10), parsed: true };
  if (typeof v === "number" && v > 20000 && v < 80000) {
    return { text: new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10), parsed: true };
  }
  const s = txt(v);
  const ok = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return y >= 1900 && y <= 2200 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
      ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      : null;
  };
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/);
  if (m) { const r = ok(+m[1], +m[2], +m[3]); if (r) return { text: r, parsed: true }; }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); // DD/MM/YYYY (India)
  if (m) { const r = ok(+m[3], +m[2], +m[1]); if (r) return { text: r, parsed: true }; }
  if (/[a-z]{3}/i.test(s)) {
    const t = Date.parse(s + " UTC");
    if (!isNaN(t)) { const d = new Date(t); return { text: d.toISOString().slice(0, 10), parsed: true }; }
  }
  return { text: s, parsed: false };
}

type Row = { row: number; cells: Record<string, unknown> };
interface SheetRead { found: boolean; name: string; columns: string[]; rows: Row[]; headerRow: number }

function readSheet(wb: XLSX.WorkBook, want: string): SheetRead {
  const name = wb.SheetNames.find((n) => n.trim().toLowerCase() === want.toLowerCase());
  if (!name) return { found: false, name: want, columns: [], rows: [], headerRow: 1 };
  const ws = wb.Sheets[name];
  if (!ws["!ref"]) return { found: true, name: want, columns: [], rows: [], headerRow: 1 };
  const start = XLSX.utils.decode_range(ws["!ref"]).s.r;
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "", blankrows: true });
  const blank = (r: unknown[]) => r.every((c) => txt(c) === "");
  const hi = aoa.findIndex((r) => !blank(r));
  if (hi < 0) return { found: true, name: want, columns: [], rows: [], headerRow: 1 };
  const columns = aoa[hi].map(norm);
  const rows: Row[] = [];
  for (let i = hi + 1; i < aoa.length; i++) {
    if (blank(aoa[i])) continue;
    const cells: Record<string, unknown> = {};
    columns.forEach((c, j) => { if (c && !(c in cells)) cells[c] = aoa[i][j]; });
    rows.push({ row: start + i + 1, cells });
  }
  return { found: true, name: want, columns, rows, headerRow: start + hi + 1 };
}

export function looksLikeWorkbook(buf: Buffer): boolean {
  const zip = buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b;
  const ole = buf.length > 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
  return zip || ole;
}

type FeeRes = { ok: true; v: number } | { ok: false; code: "FEE_MISSING" | "FEE_NOT_NUMBER" | "FEE_NEGATIVE" };
function feeCell(v: unknown): FeeRes {
  if (txt(v) === "") return { ok: false, code: "FEE_MISSING" };
  const n = typeof v === "number" ? (Number.isFinite(v) ? Math.round(v) : null) : parseFee(String(v));
  if (n === null || typeof v === "boolean") return { ok: false, code: "FEE_NOT_NUMBER" };
  if (n < 0) return { ok: false, code: "FEE_NEGATIVE" };
  return { ok: true, v: n };
}

export function parseRoster(buf: Buffer, now = new Date()): ParsedRoster {
  const res: ParsedRoster = { creators: [], invitations: [], errors: [], warnings: [], managerEmails: [] };
  const err = (e: RosterError) => res.errors.push(e);
  let wb: XLSX.WorkBook;
  try {
    if (!looksLikeWorkbook(buf)) throw new Error("not a workbook");
    wb = XLSX.read(buf, { type: "buffer", cellDates: false });
  } catch {
    err({ code: "BAD_FILE_TYPE", sheet: null, row: null, message: "The file could not be read as an Excel workbook (.xlsx or .xls)." });
    return res;
  }
  const cs = readSheet(wb, "Creators");
  const is = readSheet(wb, "Invitations");
  for (const s of [cs, is]) {
    if (!s.found) err({ code: "MISSING_SHEET", sheet: s.name, row: null, message: `The workbook has no "${s.name}" sheet.` });
  }
  const checkCols = (s: SheetRead, req: string[]) => {
    if (!s.found) return;
    if (!s.columns.length) return;
    for (const c of req) {
      if (!s.columns.includes(c)) err({ code: "MISSING_COLUMN", sheet: s.name, row: s.headerRow, field: c, message: `${s.name} sheet is missing the required column "${c}".` });
    }
    for (const c of s.columns) {
      if (c && !req.includes(c)) res.warnings.push({ code: "UNKNOWN_COLUMN", sheet: s.name, row: s.headerRow, message: `${s.name} sheet has an unknown column "${c}" (ignored).` });
    }
  };
  checkCols(cs, CREATOR_COLS);
  checkCols(is, INVITE_COLS);
  for (const s of [cs, is]) {
    if (s.found && !s.rows.length) err({ code: "EMPTY_SHEET", sheet: s.name, row: null, message: `${s.name} sheet has no data rows.` });
  }
  const has = (s: SheetRead, c: string) => s.columns.includes(c);

  // Creators
  const seenCreator = new Map<string, number>();
  const creatorIds = new Set<string>();
  for (const { row, cells } of cs.rows) {
    const id = txt(cells.creator_id);
    const where = `Creators row ${row}${id ? ` (${id})` : ""}`;
    if (has(cs, "creator_id")) {
      if (!id) err({ code: "CREATOR_MISSING_ID", sheet: "Creators", row, field: "creator_id", message: `${where}: creator_id is blank.` });
      else if (seenCreator.has(id.toLowerCase())) err({ code: "CREATOR_DUPLICATE_ID", sheet: "Creators", row, creator_id: id, field: "creator_id", message: `${where}: creator_id ${id} already appears on row ${seenCreator.get(id.toLowerCase())}.` });
      else { seenCreator.set(id.toLowerCase(), row); creatorIds.add(id.toLowerCase()); }
    }
    const email = txt(cells.email).toLowerCase();
    if (has(cs, "email")) {
      if (!email) err({ code: "CREATOR_NO_EMAIL", sheet: "Creators", row, creator_id: id || undefined, field: "email", message: `${where}: creator has no email address.` });
      else if (!EMAIL.test(email)) err({ code: "CREATOR_BAD_EMAIL", sheet: "Creators", row, creator_id: id || undefined, field: "email", message: `${where}: "${email}" is not a valid email address.` });
    }
    const name = txt(cells.name);
    if (has(cs, "name") && !name) res.warnings.push({ code: "NAME_BLANK", sheet: "Creators", row, message: `${where}: name is blank; the greeting will say "Hi there".` });
    const fees: Record<string, number> = {};
    for (const f of ["standard_fee", "max_fee"] as const) {
      if (!has(cs, f)) continue;
      const r = feeCell(cells[f]);
      const msg = { FEE_MISSING: "is blank", FEE_NOT_NUMBER: `("${txt(cells[f])}") is not a number`, FEE_NEGATIVE: "is negative" } as const;
      if (!r.ok) err({ code: r.code, sheet: "Creators", row, creator_id: id || undefined, field: f, message: `${where}: ${f} ${msg[r.code]}.` });
      else fees[f] = r.v;
    }
    if (fees.standard_fee !== undefined && fees.max_fee !== undefined && fees.standard_fee > fees.max_fee) {
      err({ code: "FEE_STANDARD_ABOVE_MAX", sheet: "Creators", row, creator_id: id || undefined, field: "standard_fee", message: `${where}: standard_fee ${fees.standard_fee} is above max_fee ${fees.max_fee}.` });
    }
    if (id && email && fees.standard_fee !== undefined && fees.max_fee !== undefined) {
      res.creators.push({ row, creator_id: id, name, email, niche: txt(cells.niche), standard_fee: fees.standard_fee, max_fee: fees.max_fee });
    }
  }

  // Invitations
  const seenInvite = new Map<string, number>();
  const seenInvitedCreator = new Map<string, string>();
  const managers = new Set<string>();
  for (const { row, cells } of is.rows) {
    const id = txt(cells.invite_id);
    const cid = txt(cells.creator_id);
    const where = `Invitations row ${row}${id ? ` (${id})` : ""}`;
    const base = { sheet: "Invitations", row, invite_id: id || undefined, creator_id: cid || undefined };
    if (has(is, "invite_id")) {
      if (!id) err({ code: "INVITE_MISSING_ID", ...base, field: "invite_id", message: `${where}: invite_id is blank.` });
      else if (seenInvite.has(id.toLowerCase())) err({ code: "INVITE_DUPLICATE_ID", ...base, field: "invite_id", message: `${where}: invite_id ${id} already appears on row ${seenInvite.get(id.toLowerCase())}.` });
      else seenInvite.set(id.toLowerCase(), row);
    }
    if (has(is, "creator_id") && has(cs, "creator_id")) {
      if (!cid) err({ code: "INVITE_UNKNOWN_CREATOR", ...base, field: "creator_id", message: `${where}: creator_id is blank, so no creator on the Creators sheet matches.` });
      else if (!creatorIds.has(cid.toLowerCase())) err({ code: "INVITE_UNKNOWN_CREATOR", ...base, field: "creator_id", message: `${where}: creator ${cid} is not on the Creators sheet.` });
      else if (seenInvitedCreator.has(cid.toLowerCase())) err({ code: "INVITE_DUPLICATE_CREATOR", ...base, field: "creator_id", message: `${where}: creator ${cid} is already invited by ${seenInvitedCreator.get(cid.toLowerCase())}.` });
      else seenInvitedCreator.set(cid.toLowerCase(), id || `row ${row}`);
    }
    const mgr = txt(cells.manager_email).toLowerCase();
    if (has(is, "manager_email")) {
      if (!mgr) err({ code: "INVITE_NO_MANAGER_EMAIL", ...base, field: "manager_email", message: `${where}: manager_email is blank.` });
      else if (!EMAIL.test(mgr)) err({ code: "INVITE_BAD_MANAGER_EMAIL", ...base, field: "manager_email", message: `${where}: manager_email "${mgr}" is not a valid email address.` });
      else managers.add(mgr);
    }
    for (const f of ["campaign", "deliverables", "post_deadline"] as const) {
      if (has(is, f) && txt(cells[f]) === "") err({ code: "INVITE_MISSING_FIELD", ...base, field: f, message: `${where}: ${f} is blank.` });
    }
    let deadline = "";
    if (has(is, "post_deadline") && txt(cells.post_deadline) !== "") {
      const d = normaliseDeadline(cells.post_deadline);
      deadline = d.text;
      if (!d.parsed) res.warnings.push({ code: "DEADLINE_UNPARSEABLE", sheet: "Invitations", row, message: `${where}: post_deadline "${d.text}" is not a recognised date; it will be sent as written.` });
      else if (d.text < now.toISOString().slice(0, 10)) res.warnings.push({ code: "DEADLINE_PAST", sheet: "Invitations", row, message: `${where}: post_deadline ${d.text} is in the past.` });
    }
    res.invitations.push({ row, invite_id: id, creator_id: cid, campaign: txt(cells.campaign), deliverables: txt(cells.deliverables), post_deadline: deadline, manager_email: mgr });
  }
  if (res.invitations.length > MAX_INVITES) {
    err({ code: "TOO_MANY_INVITATIONS", sheet: "Invitations", row: null, message: `The file has ${res.invitations.length} invitations; the maximum is ${MAX_INVITES}.` });
  }
  const invited = new Set(res.invitations.map((i) => i.creator_id.toLowerCase()));
  for (const c of res.creators) {
    if (!invited.has(c.creator_id.toLowerCase())) res.warnings.push({ code: "CREATOR_NOT_INVITED", sheet: "Creators", row: c.row, message: `Creators row ${c.row} (${c.creator_id}): creator is on the sheet but has no invitation.` });
  }
  res.managerEmails = [...managers];
  return res;
}
