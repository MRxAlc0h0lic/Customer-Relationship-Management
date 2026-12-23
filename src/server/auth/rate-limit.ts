import "server-only";
import { db } from "../db";
import { tooMany } from "../errors";

const WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES_PER_EMAIL = 5;
export const MAX_FAILURES_PER_IP = 25;

/**
 * Database-backed login throttling (works across multiple app instances).
 * Counts failed attempts per email and per IP within a 15 minute window.
 */
export async function assertLoginAllowed(email: string, ip: string) {
  const since = new Date(Date.now() - WINDOW_MS);
  const [byEmail, byIp] = await Promise.all([
    db.loginAttempt.count({ where: { key: `email:${email}`, success: false, createdAt: { gte: since } } }),
    db.loginAttempt.count({ where: { key: `ip:${ip}`, success: false, createdAt: { gte: since } } }),
  ]);
  if (byEmail >= MAX_FAILURES_PER_EMAIL || byIp >= MAX_FAILURES_PER_IP) {
    throw tooMany("Too many failed login attempts. Try again in 15 minutes.");
  }
}

export async function recordLoginAttempt(email: string, ip: string, success: boolean) {
  await db.loginAttempt.createMany({
    data: [
      { key: `email:${email}`, success },
      { key: `ip:${ip}`, success },
    ],
  });
  if (success) {
    // A successful login clears the email counter.
    await db.loginAttempt.deleteMany({ where: { key: `email:${email}`, success: false } });
  }
}

/** Simple fixed-window limiter for expensive endpoints (per process). */
const buckets = new Map<string, { count: number; resetAt: number }>();
export function assertRate(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  b.count++;
  if (b.count > limit) throw tooMany();
}
