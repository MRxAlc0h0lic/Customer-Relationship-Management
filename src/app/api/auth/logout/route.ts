import { NextResponse, type NextRequest } from "next/server";
import { revokeSessionToken, resolveSession, SESSION_COOKIE } from "@/server/auth/session";
import { db } from "@/server/db";
import { clientIp } from "@/server/http";
import { authAudit } from "@/server/auth/service";
import { isDatabaseError, logDatabaseError } from "@/server/errors";

export async function POST(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      const s = await resolveSession(token);
      await revokeSessionToken(token);
      if (s) {
        await db.accessEvent.create({ data: { userId: s.userId, type: "LOGOUT", ip: clientIp(req.headers) } });
        await db.user.update({ where: { id: s.userId }, data: { lastSeenAt: null, currentRoute: null, currentCompanyId: null } });
        await authAudit(s.userId, "logout", { email: s.user.email }, clientIp(req.headers));
      }
    } catch (e) {
      // The cookie is still cleared below, so the browser is signed out even if the database is down.
      if (!isDatabaseError(e)) throw e;
      logDatabaseError("logout", e);
    }
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
