import { companyApi } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { commitImport } from "@/server/services/import-export";
import { readImportForm } from "../_form";

export const POST = companyApi(async ({ req, ctx }) => {
  assertRate(`import-commit:${ctx.actor.id}`, 10, 60_000);
  const f = await readImportForm(req);
  return commitImport(ctx, f.entity, f.file, f.mapping, { sheet: f.sheet, mode: f.mode });
});
