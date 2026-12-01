import { q, pgArray } from "../db";
import { classifyReply, fallbackClassify } from "./classify";
import { decide } from "./decide";
import { dispatch } from "./outbound";
import { OPT_OUT_RE, stripQuoted } from "./guards";
import { invitationById, logEvent, saveState, stateOf, type InvRow } from "./repo";
import { HttpError } from "../http";

export const MAX_BODY = 20000;

export interface ReplyInput {
  invitationId: string;
  body: string;
  from?: string | null;
  subject?: string | null;
  source: "resend" | "simulated" | "gmail";
  providerId?: string | null;
}

export async function handleReply(inp: ReplyInput) {
  let body = inp.body;
  const notes: string[] = [];
  if (body.length > MAX_BODY) { body = body.slice(0, MAX_BODY); notes.push("body_truncated_to_20000_chars"); }
  const inv = await invitationById(inp.invitationId);
  if (!inv) throw new HttpError(404, { ok: false, error: "Invitation not found" });

  const msg = await q<{ id: string }>(
    `insert into messages(invitation_id,campaign_id,source,provider_id,from_email,subject,body)
     values ($1,$2,$3,$4,$5,$6,$7) on conflict (provider_id) do nothing returning id`,
    [inv.id, inv.campaign_id, inp.source, inp.providerId ?? null, inp.from ?? null, inp.subject ?? null, body],
  );
  if (!msg.length) return { ok: true, duplicate: true, invite_id: inv.invite_id };
  const messageId = msg[0].id;

  // 6.3 already final: store, never reply; an opt-out still sticks. No model call needed.
  if (inv.status !== "AWAITING_REPLY") {
    const cleaned = stripQuoted(body) || body;
    const opt = OPT_OUT_RE.test(cleaned) || fallbackClassify(cleaned).opt_out;
    const ignored = opt ? "invitation_final;opt_out" : "invitation_final";
    await q("update messages set handled=true, ignored_reason=$2 where id=$1", [messageId, "invitation_final"]);
    if (opt && !inv.do_not_contact) {
      await q("update invitations set do_not_contact=true, version=version+1, updated_at=now() where id=$1", [inv.id]);
    }
    await logEvent(inv.campaign_id, inv.id, "REPLY_IGNORED", inv.status, inv.status, { reason: ignored, opt_out: opt });
    const fresh = await invitationById(inv.id);
    return {
      ok: true, invite_id: inv.invite_id, classification: null, notes,
      decision: { rule: "R_FINAL", from: inv.status, to: inv.status }, emails_sent: [] as string[], invitation: fresh ? present(fresh) : null,
    };
  }

  const cls = await classifyReply(body, {
    invite_id: inv.invite_id, current_offer: inv.current_offer, standard_fee: inv.standard_fee, max_fee: inv.max_fee,
    max_offer_used: inv.max_offer_used, deliverables: inv.deliverables, post_deadline: inv.post_deadline,
  });
  const g = cls.guarded;
  await q(
    `insert into classifications(message_id,source,raw,intent,fee,fee_quote,extra_requests,opt_out,guard_notes)
     values ($1,$2,$3,$4,$5,$6,$7::text[],$8,$9::text[])`,
    [messageId, cls.source, JSON.stringify(cls.raw), g.intent, g.fee, g.fee_quote, pgArray(g.extra_requests), g.opt_out, pgArray([...notes, ...cls.notes])],
  );

  let cur: InvRow = inv;
  for (let attempt = 0; attempt < 2; attempt++) {
    const d = decide(stateOf(cur), { standard_fee: cur.standard_fee, max_fee: cur.max_fee, deliverables: cur.deliverables }, g, new Date());
    if (await saveState(cur.id, cur.version, d.next)) {
      await logEvent(cur.campaign_id, cur.id, d.event.type, d.event.from, d.event.to, { rule: d.event.rule, ...d.event.detail, message_id: messageId, guard_notes: cls.notes });
      const sent = await dispatch(cur, d.next, d.emails);
      await q("update messages set handled=true where id=$1", [messageId]);
      const fresh = (await invitationById(cur.id)) ?? cur;
      return {
        ok: true, invite_id: cur.invite_id, classification: { ...g, source: cls.source, guard_notes: cls.notes },
        decision: { rule: d.event.rule, from: d.event.from, to: d.event.to },
        emails_sent: sent.filter((s) => s.status !== "blocked").map((s) => s.subject), invitation: present(fresh),
      };
    }
    cur = (await invitationById(cur.id)) ?? cur; // lost the race: reload and decide again once
  }
  throw new HttpError(409, { ok: false, error: "The invitation changed while processing; please retry" });
}

export const present = (i: InvRow) => ({
  id: i.id, invite_id: i.invite_id, creator_id: i.creator_id, creator_name: i.creator_name, creator_email: i.creator_email,
  manager_email: i.manager_email, standard_fee: i.standard_fee, max_fee: i.max_fee, status: i.status,
  current_offer: i.current_offer, agreed_fee: i.agreed_fee, max_offer_used: i.max_offer_used,
  clarification_used: i.clarification_used, reminder_used: i.reminder_used, do_not_contact: i.do_not_contact,
  final_reason: i.final_reason, escalation_reason: i.escalation_reason, campaign_name: i.campaign_name,
  deliverables: i.deliverables, post_deadline: i.post_deadline, awaiting_since: i.awaiting_since, updated_at: i.updated_at,
});
