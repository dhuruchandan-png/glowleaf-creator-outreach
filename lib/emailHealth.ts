import { getState, setState } from "./state";

export interface EmailHealth { ok: boolean; error: string | null; at: string }

/** Remember whether the last real send worked, so an outage shows on every page instead of looking like silence. */
export async function noteSend(ok: boolean, error?: string | null) {
  try { await setState("email_health", { ok, error: ok ? null : (error ?? "unknown error").slice(0, 300), at: new Date().toISOString() }); }
  catch (e) { console.error("could not record email health", e); }
}

export async function emailHealth(): Promise<EmailHealth | null> {
  try { return ((await getState("email_health"))?.value as EmailHealth | undefined) ?? null; }
  catch (e) { console.error("could not read email health", e); return null; }
}

/** One plain sentence for a person who is not a developer, with what to do about it. */
export function friendlyEmailError(error: string | null): string {
  const e = error ?? "";
  if (/expired or revoked|invalid_grant/i.test(e)) return "Gmail access has expired, so no emails are going out. Reconnect Gmail in Settings.";
  if (/NOT_CONNECTED/i.test(e)) return "Gmail is not connected, so no emails are going out. Connect it in Settings.";
  if (/DAILY_CAP/i.test(e)) return "The daily sending limit was reached, so emails are paused. They are retried automatically.";
  return "Emails could not be sent just now. Failed emails are retried automatically; check Readiness for details.";
}
