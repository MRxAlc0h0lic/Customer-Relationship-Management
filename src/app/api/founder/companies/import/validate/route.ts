import { api } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { validateProfileImport } from "@/server/services/company-profile";
import { readProfileForm } from "../_form";

export const POST = api(async ({ req, actor }) => {
  assertRate(`import:${actor.id}`, 60, 60_000);
  const f = await readProfileForm(req);
  const res = await validateProfileImport(actor, f.file, f.mapping, f.sheet);
  return { totalRows: res.parsed.rows.length, validRows: res.valid.length, errors: res.errors };
});
