import { api } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { appChallenge } from "@/server/services/attendance-app";

/** POST → { challenge } — one-time value the app signs for its next clock action (5 minutes). */
export const POST = api(async ({ actor }) => {
  assertRate(`app-challenge:${actor.id}`, 20, 60_000);
  return appChallenge(actor);
});
