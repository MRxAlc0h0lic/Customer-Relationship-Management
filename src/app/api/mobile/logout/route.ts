import { NextResponse, type NextRequest } from "next/server";
import { resolveSession, revokeSessionToken } from "@/server/auth/session";
import { authAudit } from "@/server/auth/service";
import { bearerToken, clientIp } from "@/server/http";
import { db } from "@/server/db";
import { toResponse } from "@/server/errors";

/** POST with the bearer token: revokes that session (the app forgets the token either way). */
export async function POST(req: NextRequest) {
  try {
    const token = bearerToken(req);
    if (token) {
      const s = await resolveSession(token);
      await revokeSessionToken(token);
      if (s) {
        await db.accessEvent.create({ data: { userId: s.userId, type: "LOGOUT", ip: clientIp(req.headers), detail: "mobile app" } });
        await authAudit(s.userId, "logout", { email: s.user.email, client: "mobile" }, clientIp(req.headers));
      }
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return toResponse(e);
  }
}
