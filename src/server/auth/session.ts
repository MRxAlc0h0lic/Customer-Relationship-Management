import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "../db";

export const SESSION_COOKIE = "cp_session";
/** Sliding idle timeout. */
export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000;
/** Absolute lifetime regardless of activity. */
export const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
/** Token is rotated (old token invalidated) at most this often. */
export const SESSION_ROTATE_MS = 15 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function createSession(userId: string, meta: { ip?: string | null; userAgent?: string | null }) {
  const token = newToken();
  const now = new Date();
  await db.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    },
  });
  return { token, expiresAt: new Date(now.getTime() + SESSION_IDLE_MS) };
}

export type SessionWithUser = NonNullable<Awaited<ReturnType<typeof findSession>>>;

async function findSession(token: string) {
  return db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        include: { memberships: true },
      },
    },
  });
}

/**
 * Resolve a raw cookie token to a live session. Returns null when the session is
 * missing, revoked, expired, or the user is suspended / deleted. Suspension is therefore
 * enforced on every request that resolves a session.
 */
export async function resolveSession(token: string | undefined | null): Promise<SessionWithUser | null> {
  if (!token) return null;
  const session = await findSession(token);
  if (!session) return null;
  const now = Date.now();
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= now) return null;
  if (session.createdAt.getTime() + SESSION_ABSOLUTE_MS <= now) return null;
  if (session.user.deletedAt || session.user.isSuspended) return null;
  return session;
}

/** Rotate the token if it is older than SESSION_ROTATE_MS. Returns the new token, or null if unchanged. */
export async function rotateSessionIfDue(session: SessionWithUser): Promise<{ token: string; expiresAt: Date } | null> {
  if (Date.now() - session.rotatedAt.getTime() < SESSION_ROTATE_MS) return null;
  const token = newToken();
  const expiresAt = new Date(Math.min(Date.now() + SESSION_IDLE_MS, session.createdAt.getTime() + SESSION_ABSOLUTE_MS));
  // Conditional update guards against two concurrent rotations of the same token.
  const res = await db.session.updateMany({
    where: { id: session.id, tokenHash: session.tokenHash },
    data: { tokenHash: hashToken(token), rotatedAt: new Date(), expiresAt },
  });
  if (res.count === 0) return null;
  await db.accessEvent.create({ data: { userId: session.userId, type: "SESSION_ROTATED" } });
  return { token, expiresAt };
}

export async function revokeSessionToken(token: string) {
  await db.session.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string) {
  await db.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}
