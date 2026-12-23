import { NextResponse, type NextRequest } from "next/server";
import { signup } from "@/server/auth/service";
import { SESSION_COOKIE } from "@/server/auth/session";
import { assertSameOrigin, clientIp, readJson, sessionCookieOptions } from "@/server/http";
import { toResponse } from "@/server/errors";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const res = await signup(await readJson(req), { ip: clientIp(req.headers), userAgent: req.headers.get("user-agent") });
    const out = NextResponse.json({ ok: true, access: res.access });
    out.cookies.set(SESSION_COOKIE, res.token, sessionCookieOptions(res.expiresAt));
    return out;
  } catch (e) {
    return toResponse(e);
  }
}
