import { NextResponse, type NextRequest } from "next/server";
import { login } from "@/server/auth/service";
import { SESSION_COOKIE } from "@/server/auth/session";
import { clientIp, readJson, sessionCookieOptions } from "@/server/http";
import { toResponse } from "@/server/errors";

export async function POST(req: NextRequest) {
  try {
    const res = await login(await readJson(req), { ip: clientIp(req.headers), userAgent: req.headers.get("user-agent") });
    const out = NextResponse.json({ ok: true, mustResetPassword: res.mustResetPassword, access: res.access });
    out.cookies.set(SESSION_COOKIE, res.token, sessionCookieOptions(res.expiresAt));
    return out;
  } catch (e) {
    return toResponse(e);
  }
}
