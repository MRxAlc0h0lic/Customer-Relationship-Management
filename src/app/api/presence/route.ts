import { api, readJson } from "@/server/http";
import { heartbeat } from "@/server/services/activity-log";

export const POST = api(async ({ req, actor }) => {
  await heartbeat(actor, await readJson(req));
  return { ok: true };
}, { allowPendingReset: true });
