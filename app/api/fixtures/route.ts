import { FIXTURE_INFO } from "@/lib/fixtures";
import { json, withErrors } from "@/lib/http";

export const GET = withErrors(async () => json({ ok: true, fixtures: FIXTURE_INFO }));
export { OPTIONS } from "@/lib/http";
