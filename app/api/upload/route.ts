import { createFromFile, reject } from "@/lib/engine/campaign";
import { json, withErrors } from "@/lib/http";
import { MAX_BYTES } from "@/lib/roster";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = withErrors(async (req: Request) => {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ ok: false, errors: [{ code: "NO_FILE", message: "No file was uploaded. Send a multipart form with a file in the field named \"file\"." }] }, 400);
  }
  let file = form.get("file");
  if (!(file instanceof File)) file = [...form.values()].find((v): v is File => v instanceof File) ?? null;
  if (!(file instanceof File) || file.size === 0 && !file.name) {
    return json({ ok: false, errors: [{ code: "NO_FILE", message: "No file was uploaded. Send a multipart form with a file in the field named \"file\"." }] }, 400);
  }
  if (!/\.xlsx?$/i.test(file.name)) {
    return json({ ok: false, errors: [{ code: "BAD_FILE_TYPE", message: `"${file.name}" is not an Excel file. Upload a .xlsx or .xls workbook.` }] }, 400);
  }
  if (file.size > MAX_BYTES) {
    const r = await reject(file.name, { errors: [{ code: "FILE_TOO_LARGE", sheet: null, row: null, message: "The file is larger than 5 MB." }], warnings: [], managerEmails: [] });
    return json(r, 422);
  }
  const res = await createFromFile(Buffer.from(await file.arrayBuffer()), file.name);
  if (!res.ok) {
    // An unreadable workbook is a wrong-file problem, not a roster problem.
    if (res.status === "BAD_FILE") return json({ ok: false, errors: res.errors }, 400);
    return json(res, 422);
  }
  return json(res, 201);
});
export { OPTIONS } from "@/lib/http";
