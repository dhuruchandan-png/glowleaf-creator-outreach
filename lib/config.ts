const int = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v && Number.isFinite(n) && n >= 0 ? n : d;
};

export const cfg = () => {
  const hasResend = !!process.env.RESEND_API_KEY;
  const wanted = (process.env.EMAIL_MODE || "live").toLowerCase();
  const hasGoogle = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  let emailMode: "live" | "redirect" | "log" | "gmail" = wanted === "gmail" ? "gmail" : wanted === "redirect" ? "redirect" : wanted === "log" ? "log" : "live";
  if (emailMode === "gmail" && !hasGoogle) emailMode = "log";
  else if (emailMode !== "gmail" && !hasResend) emailMode = "log";
  if (emailMode === "redirect" && !process.env.EMAIL_REDIRECT_TO) emailMode = "log";
  return {
    emailMode,
    hasResend,
    hasGemini: !!process.env.GEMINI_API_KEY,
    geminiModel: process.env.GEMINI_MODEL || "gemini-flash-latest",
    from: process.env.EMAIL_FROM || "Glowleaf Partnerships <onboarding@resend.dev>",
    inboundDomain: process.env.INBOUND_DOMAIN || "inbound.example.com",
    redirectTo: process.env.EMAIL_REDIRECT_TO || "",
    reminderMin: int(process.env.REMINDER_AFTER_MIN, 30),
    noResponseMin: int(process.env.NO_RESPONSE_AFTER_MIN, 30),
    deadlineMin: int(process.env.CAMPAIGN_DEADLINE_MIN, 110),
    gmailDailyCap: int(process.env.GMAIL_DAILY_CAP, 400),
    appUrl: process.env.NEXT_PUBLIC_APP_URL || "",
    commit: (process.env.VERCEL_GIT_COMMIT_SHA || "dev").slice(0, 7),
  };
};
