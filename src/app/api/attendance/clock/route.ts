import { api, readJson } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { clock } from "@/server/services/attendance";

/** POST { action, method, response?, deviceId?, geo?, notes?, company?: id|slug|null } — the global clock. */
export const POST = api(async ({ req, actor }) => {
  assertRate(`clock:${actor.id}`, 10, 60_000);
  return clock(actor, await readJson(req), { origin: req.headers.get("origin"), userAgent: req.headers.get("user-agent") }, null);
});
