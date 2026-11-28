import { q } from "../db";
import type { InvitationState } from "../types";
import type { Ctx } from "../email/templates";

export interface InvRow extends InvitationState {
  id: string; campaign_id: string; row_order: number; invite_id: string; creator_ref: string;
  campaign_name: string; deliverables: string; post_deadline: string; manager_email: string;
  version: number; updated_at: Date;
  // joined creator
  creator_id: string; creator_name: string; creator_email: string; niche: string; standard_fee: number; max_fee: number;
}

const SELECT = `select i.*, c.creator_id, c.name as creator_name, c.email as creator_email, c.niche, c.standard_fee, c.max_fee
  from invitations i join creators c on c.id = i.creator_ref`;

export const invitationsOf = (campaignId: string) => q<InvRow>(`${SELECT} where i.campaign_id=$1 order by i.row_order`, [campaignId]);
export const invitationById = async (id: string) => (await q<InvRow>(`${SELECT} where i.id=$1`, [id]))[0] ?? null;

export const ctxOf = (i: InvRow): Ctx => ({
  invite_id: i.invite_id, campaign: i.campaign_name, deliverables: i.deliverables, deadline: i.post_deadline,
  name: i.creator_name, creator_email: i.creator_email, standard_fee: i.standard_fee, max_fee: i.max_fee, current_offer: i.current_offer,
});

export const stateOf = (i: InvRow): InvitationState => ({
  status: i.status, current_offer: i.current_offer, agreed_fee: i.agreed_fee, max_offer_used: i.max_offer_used,
  clarification_used: i.clarification_used, reminder_used: i.reminder_used, do_not_contact: i.do_not_contact,
  awaiting_since: i.awaiting_since, final_reason: i.final_reason, escalation_reason: i.escalation_reason,
});

/** Optimistic-locked update. Returns false if someone else changed the row first. */
export async function saveState(id: string, version: number, s: InvitationState): Promise<boolean> {
  const rows = await q(
    `update invitations set status=$3,current_offer=$4,agreed_fee=$5,max_offer_used=$6,clarification_used=$7,
       reminder_used=$8,do_not_contact=$9,awaiting_since=$10,final_reason=$11,escalation_reason=$12,
       version=version+1,updated_at=now()
     where id=$1 and version=$2 returning id`,
    [id, version, s.status, s.current_offer, s.agreed_fee, s.max_offer_used, s.clarification_used, s.reminder_used, s.do_not_contact, s.awaiting_since, s.final_reason, s.escalation_reason],
  );
  return rows.length === 1;
}

export const logEvent = (campaignId: string, invitationId: string | null, type: string, from: string | null, to: string | null, detail: unknown) =>
  q("insert into events(campaign_id,invitation_id,type,from_status,to_status,detail) values ($1,$2,$3,$4,$5,$6)", [campaignId, invitationId, type, from, to, JSON.stringify(detail ?? {})]);

export const summaryLine = (i: { invite_id: string; status: string; agreed_fee: number | null }) =>
  `${i.invite_id} | ${i.status} | ${i.status === "CONFIRMED" && i.agreed_fee !== null ? i.agreed_fee : "-"}`;
