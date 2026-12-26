import { api, readJson } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { appClock } from "@/server/services/attendance-app";

/** POST { action, credentialId, signature, geo: { lat, lng, accuracy, mocked }, company? } */
export const POST = api(async ({ req, actor }) => {
  assertRate(`clock:${actor.id}`, 10, 60_000);
  return appClock(actor, await readJson(req), { userAgent: req.headers.get("user-agent") });
});
