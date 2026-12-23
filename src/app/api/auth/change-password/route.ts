import { api, readJson } from "@/server/http";
import { changePassword } from "@/server/auth/service";

export const POST = api(async ({ req, actor }) => {
  await changePassword(actor, await readJson(req));
  return { ok: true };
}, { allowPendingReset: true });
