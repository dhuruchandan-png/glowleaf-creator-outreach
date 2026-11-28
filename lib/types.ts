export type Status = "AWAITING_REPLY" | "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";
export const FINAL: Status[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
export type Intent = "ACCEPT" | "COUNTER" | "WANTS_MORE" | "DECLINE" | "UNCLEAR" | "QUESTION" | "OPT_OUT";
export type ExtraReq = "exclusivity" | "ad_usage" | "other_terms";
export type EmailKind =
  | "INVITE" | "CONFIRM" | "COUNTER_MAX" | "POLITE_NO" | "CLARIFY" | "REMINDER"
  | "HOLDING" | "ESCALATION" | "SUMMARY" | "FILE_ERROR";

export interface RosterError {
  code: string;
  sheet: string | null;
  row: number | null;
  invite_id?: string;
  creator_id?: string;
  field?: string;
  message: string;
}
export interface RosterWarning { code: string; sheet: string | null; row: number | null; message: string }

export interface InvitationState {
  status: Status;
  current_offer: number;
  agreed_fee: number | null;
  max_offer_used: boolean;
  clarification_used: boolean;
  reminder_used: boolean;
  do_not_contact: boolean;
  awaiting_since: Date | null;
  final_reason: string | null;
  escalation_reason: string | null;
}
export interface GuardedClassification {
  intent: Intent;
  fee: number | null;
  fee_quote: string | null;
  extra_requests: ExtraReq[];
  extra_request_quote: string | null;
  opt_out: boolean;
}
export interface EmailIntent {
  kind: EmailKind;
  to: "creator" | "manager";
  fee?: number;
  request?: string;
  quote?: string | null;
}
export interface EventRecord {
  type: string;
  rule: string;
  from: Status;
  to: Status;
  detail: Record<string, unknown>;
}
