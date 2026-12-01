import { runReadiness } from "@/lib/readiness";
import { json, withErrors } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ?probe=1 makes one real Gemini call (costs a little, takes a few seconds); the default is free and instant.
export const GET = withErrors(async (req: Request) => {
  const probeAi = new URL(req.url).searchParams.get("probe") === "1";
  const items = await runReadiness({ probeAi });
  const counts = { pass: 0, warn: 0, fail: 0, info: 0 };
  for (const i of items) counts[i.status]++;
  return json({ ok: counts.fail === 0, counts, items });
});
export { OPTIONS } from "@/lib/http";
