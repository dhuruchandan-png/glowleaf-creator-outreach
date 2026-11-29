import { FIXTURES } from "@/lib/fixtures";
import { HttpError, withErrors } from "@/lib/http";

export const GET = withErrors(async (_req: Request, ctx: { params: Promise<{ name: string }> }) => {
  const { name } = await ctx.params;
  const build = Object.hasOwn(FIXTURES, name) ? FIXTURES[name] : null;
  if (!build) throw new HttpError(404, { ok: false, error: "Unknown test file" });
  const out = build();
  const type = name.endsWith(".txt") ? "text/plain" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return new Response(typeof out === "string" ? out : new Uint8Array(out), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Access-Control-Allow-Origin": "*" },
  });
});
export { OPTIONS } from "@/lib/http";
