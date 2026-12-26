import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveSession, rotateSessionIfDue, SESSION_COOKIE } from "./auth/session";
import { companyCtx, type Actor, type CompanyCtx } from "./context";
import { forbidden, toResponse, unauthorized } from "./errors";
import { db } from "./db";

export function clientIp(h: Headers): string {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export function sessionCookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}

/** Reject cross-site state-changing requests (defence in depth on top of SameSite=Lax). */
export function assertSameOrigin(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw forbidden("Cross-origin request blocked");
  } catch (e) {
    if (e instanceof Error && e.message.includes("Cross-origin")) throw e;
    throw forbidden("Invalid origin");
  }
}

/** `Authorization: Bearer <token>` (phone app), or null. */
export function bearerToken(req: NextRequest): string | null {
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(req.headers.get("authorization") ?? "");
  return m ? m[1] : null;
}

type Params = Record<string, string>;
interface HandlerArgs {
  req: NextRequest;
  actor: Actor;
  params: Params;
}

/**
 * Wrap an authenticated API handler: resolves the session (enforcing suspension on every request),
 * rotates the session token when due, maps errors to JSON responses.
 */
export function api(handler: (a: HandlerArgs) => Promise<unknown>, opts: { allowPendingReset?: boolean } = {}) {
  return async (req: NextRequest, context: { params: Promise<Params> }) => {
    let rotated: { token: string; expiresAt: Date } | null = null;
    try {
      assertSameOrigin(req);
      // Browsers use the session cookie; the phone app sends the same kind of token as a bearer header.
      const cookieToken = req.cookies.get(SESSION_COOKIE)?.value;
      const bearer = cookieToken ? null : bearerToken(req);
      const session = await resolveSession(cookieToken ?? bearer);
      if (!session) throw unauthorized();
      const ip = clientIp(req.headers);
      const actor: Actor = {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        nameAr: session.user.nameAr,
        isFounder: session.user.systemRole === "FOUNDER_ADMIN",
        mustResetPassword: session.user.mustResetPassword,
        memberships: session.user.memberships,
        sessionId: session.id,
        ip,
      };
      if (actor.mustResetPassword && !opts.allowPendingReset) throw forbidden("Password reset required");
      // A bearer token is never rotated: the app has no cookie jar to receive the new one.
      rotated = bearer ? null : await rotateSessionIfDue(session);
      const result = await handler({ req, actor, params: ((await context?.params) ?? {}) as Params });
      const res = result instanceof Response ? (result as NextResponse) : NextResponse.json(result ?? { ok: true });
      if (rotated && res instanceof NextResponse) res.cookies.set(SESSION_COOKIE, rotated.token, sessionCookieOptions(rotated.expiresAt));
      return res;
    } catch (err) {
      const res = toResponse(err);
      if (rotated) res.cookies.set(SESSION_COOKIE, rotated.token, sessionCookieOptions(rotated.expiresAt));
      return res;
    }
  };
}

/** Same as `api` but also resolves and authorises the company in `params.company`. */
export function companyApi(handler: (a: HandlerArgs & { ctx: CompanyCtx }) => Promise<unknown>) {
  return api(async (a) => {
    const ctx = await companyCtx(a.actor, a.params.company);
    return handler({ ...a, ctx });
  });
}

export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

// ───────────── Server components ─────────────

/** For public pages (the company launcher): the signed-in actor, or null. Never redirects. */
export async function optionalActor(): Promise<Actor | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await resolveSession(token);
  if (!session || session.user.mustResetPassword) return null;
  const h = await headers();
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    nameAr: session.user.nameAr,
    isFounder: session.user.systemRole === "FOUNDER_ADMIN",
    mustResetPassword: session.user.mustResetPassword,
    memberships: session.user.memberships,
    sessionId: session.id,
    ip: clientIp(h),
  };
}

/** For pages: resolves the actor or redirects to /login. Suspension is checked by resolveSession. */
export async function pageActor(opts: { allowPendingReset?: boolean } = {}): Promise<Actor> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await resolveSession(token);
  if (!session) redirect("/login");
  if (session.user.mustResetPassword && !opts.allowPendingReset) redirect("/reset-password");
  const h = await headers();
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    nameAr: session.user.nameAr,
    isFounder: session.user.systemRole === "FOUNDER_ADMIN",
    mustResetPassword: session.user.mustResetPassword,
    memberships: session.user.memberships,
    sessionId: session.id,
    ip: clientIp(h),
  };
}

/** For pages under /c/[company]: 404s if the actor cannot enter the company. */
export async function pageCompanyCtx(slug: string): Promise<CompanyCtx> {
  const actor = await pageActor();
  try {
    return await companyCtx(actor, slug);
  } catch {
    const { notFound } = await import("next/navigation");
    return notFound();
  }
}

export async function companiesForActor(actor: Actor) {
  const all = await db.company.findMany({ orderBy: { createdAt: "asc" } });
  if (actor.isFounder) return all.map((c) => ({ ...c, role: "FOUNDER_ADMIN" as const, suspended: false }));
  return all
    .map((c) => {
      const m = actor.memberships.find((x) => x.companyId === c.id);
      return m ? { ...c, role: m.role, suspended: m.isSuspended } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
}
