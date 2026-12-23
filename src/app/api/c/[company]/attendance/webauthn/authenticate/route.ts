import { NextResponse } from "next/server";
import { companyApi } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { authenticationOptions } from "@/server/services/attendance";

/** POST: WebAuthn authentication options for a clock-in / clock-out. */
export const POST = companyApi(async ({ req, actor }) => {
  assertRate(`webauthn:${actor.id}`, 20, 60_000);
  return NextResponse.json(await authenticationOptions(actor, req.headers.get("origin")));
});
