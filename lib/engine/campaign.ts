import crypto from "node:crypto";
import { cfg } from "../config";
import { q } from "../db";
import { renderCreatorEmail, renderFileError } from "../email/templates";
import { replyToFor, sendBatch, sendEmail } from "../email/send";
import { friendlyEmailError } from "../emailHealth";
import { parseRoster } from "../roster";
import type { RosterWarning } from "../types";
import { ctxOf, invitationsOf } from "./repo";

export async function createFromFile(buf: Buffer, fileName: string) {
  const now = new Date();
  const parsed = parseRoster(buf, now);
  if (parsed.errors.length === 1 && parsed.errors[0].code === "BAD_FILE_TYPE") return { ok: false as const, status: "BAD_FILE" as const, errors: parsed.errors };
  if (parsed.errors.length) return reject(fileName, parsed);

  const c = cfg();
  const campaignId = crypto.randomUUID();
  const deadline = new Date(now.getTime() + c.deadlineMin * 60000);
  await q("insert into campaigns(id,file_name,status,warnings,deadline_at,created_at) values ($1,$2,'ACTIVE',$3,$4,$5)", [campaignId, fileName, JSON.stringify(parsed.warnings), deadline, now]);

  // Bulk insert creators (only those invited keep a row; all valid creators are stored for context).
  const cRows = parsed.creators.map((x) => ({ id: crypto.randomUUID(), ...x }));
  const byKey = new Map(cRows.map((x) => [x.creator_id.toLowerCase(), x]));
  await q(
    `insert into creators(id,campaign_id,creator_id,name,email,niche,standard_fee,max_fee)
     select id,$1::uuid,creator_id,name,email,niche,standard_fee,max_fee
     from jsonb_to_recordset($2::jsonb) as t(id uuid,creator_id text,name text,email text,niche text,standard_fee int,max_fee int)`,
    [campaignId, JSON.stringify(cRows)],
  );
  const iRows = parsed.invitations.map((x, idx) => {
    const cr = byKey.get(x.creator_id.toLowerCase())!;
    return { id: crypto.randomUUID(), row_order: idx, invite_id: x.invite_id, creator_ref: cr.id, campaign_name: x.campaign, deliverables: x.deliverables, post_deadline: x.post_deadline, manager_email: x.manager_email, current_offer: cr.standard_fee };
  });
  await q(
    `insert into invitations(id,campaign_id,row_order,invite_id,creator_ref,campaign_name,deliverables,post_deadline,manager_email,status,current_offer,awaiting_since)
     select id,$1::uuid,row_order,invite_id,creator_ref,campaign_name,deliverables,post_deadline,manager_email,'AWAITING_REPLY',current_offer,$3::timestamptz
     from jsonb_to_recordset($2::jsonb) as t(id uuid,row_order int,invite_id text,creator_ref uuid,campaign_name text,deliverables text,post_deadline text,manager_email text,current_offer int)`,
    [campaignId, JSON.stringify(iRows), now],
  );
  await q("insert into events(campaign_id,type,to_status,detail) values ($1,'CAMPAIGN_CREATED','ACTIVE',$2)", [campaignId, JSON.stringify({ invitations: iRows.length, deadline_at: deadline })]);

  const invs = await invitationsOf(campaignId);
  const sent = await sendBatch(invs.map((i) => ({
    campaign_id: campaignId, invitation_id: i.id, kind: "INVITE" as const, to: i.creator_email,
    replyTo: replyToFor(i.id), rendered: renderCreatorEmail("INVITE", ctxOf(i)),
  })));
  // Never look like success when the invites did not go out: say so in the response, with what to do.
  const failed = sent.filter((s) => s.status === "failed");
  const warnings: RosterWarning[] = [...parsed.warnings];
  if (failed.length) {
    warnings.push({ code: "EMAIL_SEND_FAILED", sheet: null, row: null, message: `${failed.length} of ${sent.length} invitation emails could not be sent. ${friendlyEmailError(failed[0].error ?? null)}` });
  }
  return {
    ok: true as const,
    campaign_id: campaignId,
    status: "ACTIVE" as const,
    invitations: invs.map((i) => ({ invite_id: i.invite_id, creator_id: i.creator_id, creator_email: i.creator_email, offered_fee: i.current_offer, status: i.status })),
    emails_sent: sent.filter((s) => s.status !== "failed" && s.status !== "blocked").length,
    warnings,
    campaign_url: `${c.appUrl.replace(/\/$/, "")}/campaigns/${campaignId}`,
  };
}

export async function reject(fileName: string, parsed: { errors: any[]; warnings: any[]; managerEmails: string[] }) {
  const id = crypto.randomUUID();
  await q("insert into campaigns(id,file_name,status,errors,warnings) values ($1,$2,'REJECTED',$3,$4)", [id, fileName, JSON.stringify(parsed.errors), JSON.stringify(parsed.warnings)]);
  const inviteIds = parsed.errors.map((e) => e.invite_id).filter(Boolean) as string[];
  const rendered = renderFileError(parsed.errors, inviteIds);
  const notified: string[] = [];
  for (const m of parsed.managerEmails) {
    await sendEmail({ campaign_id: id, invitation_id: null, kind: "FILE_ERROR", to: m, rendered });
    notified.push(m);
  }
  await q("insert into events(campaign_id,type,to_status,detail) values ($1,'CAMPAIGN_REJECTED','REJECTED',$2)", [id, JSON.stringify({ errors: parsed.errors.length, notified })]);
  return { ok: false as const, status: "REJECTED" as const, campaign_id: id, message: "File rejected. Nothing was sent to creators.", errors: parsed.errors, notified };
}
