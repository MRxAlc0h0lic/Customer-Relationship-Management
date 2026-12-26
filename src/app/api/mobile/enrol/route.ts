import { api, readJson } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { appEnrol } from "@/server/services/attendance-app";

/** POST { credentialId, publicKey, deviceName } — enrol this phone's fingerprint-protected device key. */
export const POST = api(async ({ req, actor }) => {
  assertRate(`app-enrol:${actor.id}`, 5, 60_000);
  return appEnrol(actor, await readJson(req));
});
