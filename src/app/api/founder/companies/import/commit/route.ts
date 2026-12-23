import { api } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { commitProfileImport } from "@/server/services/company-profile";
import { readProfileForm } from "../_form";

export const POST = api(async ({ req, actor }) => {
  assertRate(`import:${actor.id}`, 60, 60_000);
  const f = await readProfileForm(req);
  return commitProfileImport(actor, f.file, f.mapping, { sheet: f.sheet, mode: f.mode });
});
