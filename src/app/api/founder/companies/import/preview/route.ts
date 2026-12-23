import { api } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { previewProfileImport } from "@/server/services/company-profile";
import { readProfileForm } from "../_form";

export const POST = api(async ({ req, actor }) => {
  assertRate(`import:${actor.id}`, 60, 60_000);
  const f = await readProfileForm(req);
  return previewProfileImport(actor, f.file, f.sheet);
});
