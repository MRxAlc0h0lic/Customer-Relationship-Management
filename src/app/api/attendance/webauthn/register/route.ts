import { NextResponse } from "next/server";
import { api, readJson } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { registrationOptions, verifyRegistration } from "@/server/services/attendance";

/** POST {} → registration options; POST { deviceName, response } → verify and store (one fingerprint for every company). */
export const POST = api(async ({ req, actor }) => {
  const body = (await readJson(req)) as Record<string, unknown>;
  const origin = req.headers.get("origin");
  if (!body.response) {
    assertRate(`webauthn:${actor.id}`, 20, 60_000);
    return NextResponse.json(await registrationOptions(actor, origin));
  }
  return verifyRegistration(actor, origin, body, null);
});
