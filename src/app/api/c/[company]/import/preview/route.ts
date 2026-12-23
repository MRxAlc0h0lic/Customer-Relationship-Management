import { companyApi } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { previewImport } from "@/server/services/import-export";
import { readImportForm } from "../_form";

export const POST = companyApi(async ({ req, ctx }) => {
  assertRate(`import:${ctx.actor.id}`, 60, 60_000);
  const f = await readImportForm(req);
  return previewImport(ctx, f.entity, f.file, f.sheet);
});
