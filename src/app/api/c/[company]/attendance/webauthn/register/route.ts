import { NextResponse } from "next/server";
import { companyApi, readJson } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { registrationOptions, verifyRegistration } from "@/server/services/attendance";

/**
 * POST {}                      → WebAuthn registration options (platform authenticator, user verification required)
 * POST { deviceName, response } → verify and store the credential
 * POST is used for both so the browser always sends the Origin header the relying party is derived from.
 */
export const POST = companyApi(async ({ req, ctx }) => {
  const body = (await readJson(req)) as Record<string, unknown>;
  const origin = req.headers.get("origin");
  if (!body.response) {
    assertRate(`webauthn:${ctx.actor.id}`, 20, 60_000);
    return NextResponse.json(await registrationOptions(ctx.actor, origin));
  }
  return verifyRegistration(ctx.actor, origin, body, ctx.company.id);
});
