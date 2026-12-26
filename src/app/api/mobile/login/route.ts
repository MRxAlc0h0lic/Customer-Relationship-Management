import { NextResponse, type NextRequest } from "next/server";
import { login } from "@/server/auth/service";
import { resolveSession } from "@/server/auth/session";
import { clientIp, readJson } from "@/server/http";
import { toResponse } from "@/server/errors";

/** POST { email, password } → { token, expiresAt, name, mustResetPassword } — the phone app's sign-in (no cookie). */
export async function POST(req: NextRequest) {
  try {
    const res = await login(await readJson(req), { ip: clientIp(req.headers), userAgent: req.headers.get("user-agent") });
    const session = await resolveSession(res.token);
    return NextResponse.json({ token: res.token, expiresAt: res.expiresAt, name: session?.user.name ?? "", mustResetPassword: res.mustResetPassword });
  } catch (e) {
    return toResponse(e);
  }
}
