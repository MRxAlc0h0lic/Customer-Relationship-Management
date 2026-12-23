import { companyApi } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { validateImport } from "@/server/services/import-export";
import { readImportForm } from "../_form";

export const POST = companyApi(async ({ req, ctx }) => {
  assertRate(`import:${ctx.actor.id}`, 60, 60_000);
  const f = await readImportForm(req);
  const res = await validateImport(ctx, f.entity, f.file, f.mapping, f.sheet);
  return { totalRows: res.parsed.rows.length, validRows: res.valid.length, errors: res.errors };
});
