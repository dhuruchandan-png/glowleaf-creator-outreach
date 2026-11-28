import { FIXTURES } from "@/lib/fixtures";
import { withErrors } from "@/lib/http";

export const GET = withErrors(async () => {
  const buf = FIXTURES["sample_4_invites.xlsx"]() as Buffer;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="sample_4_invites.xlsx"',
      "Access-Control-Allow-Origin": "*",
    },
  });
});
