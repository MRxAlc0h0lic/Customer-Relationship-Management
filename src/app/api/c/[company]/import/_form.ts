import type { NextRequest } from "next/server";
import { badRequest } from "@/server/errors";
import { mappingSchema } from "@/server/services/import-export";

/** Read the multipart import form shared by preview / validate / commit. */
export async function readImportForm(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Attach a file");
  const entity = String(form.get("entity") ?? "");
  const sheet = form.get("sheet") ? String(form.get("sheet")) : undefined;
  const rawMapping = form.get("mapping");
  const mapping = rawMapping ? mappingSchema.parse(JSON.parse(String(rawMapping))) : {};
  const mode = form.get("mode") === "all_or_nothing" ? ("all_or_nothing" as const) : ("valid_only" as const);
  return { file: { buf: Buffer.from(await file.arrayBuffer()), name: file.name }, entity, sheet, mapping, mode };
}
