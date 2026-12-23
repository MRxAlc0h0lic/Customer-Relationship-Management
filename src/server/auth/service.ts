import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { HttpError, badRequest, forbidden, unauthorized } from "../errors";
import { hashPassword, passwordSchema, verifyPassword } from "./password";
import { assertLoginAllowed, assertRate, recordLoginAttempt } from "./rate-limit";
import { createSession, revokeAllSessions } from "./session";
import type { Actor } from "../context";

export const loginSchema = z.object({
  email: z.string().email().max(320).transform((s) => s.trim().toLowerCase()),
  password: z.string().min(1).max(200),
});

// Constant-time-ish: verify against a dummy hash when the user does not exist.
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO5u1Lx9w7bQq3x6n8M0p8P6QnS1y8Q1y";

export async function login(input: unknown, meta: { ip: string; userAgent: string | null }) {
  const { email, password } = loginSchema.parse(input);
  await assertLoginAllowed(email, meta.ip);
  const user = await db.user.findUnique({ where: { email } });
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || user.deletedAt) {
    await recordLoginAttempt(email, meta.ip, false);
    await db.accessEvent.create({ data: { userId: user?.id ?? null, email, type: "LOGIN_FAILED", ip: meta.ip, detail: "bad credentials" } });
    await authAudit(user?.id ?? null, "login_failed", { email, reason: "bad credentials" }, meta.ip);
    throw unauthorized("Invalid email or password");
  }
  if (user.isSuspended) {
    await recordLoginAttempt(email, meta.ip, false);
    await db.accessEvent.create({ data: { userId: user.id, email, type: "LOGIN_FAILED", ip: meta.ip, detail: "suspended" } });
    await authAudit(user.id, "login_failed", { email, reason: "suspended" }, meta.ip);
    throw unauthorized("This account is suspended. Contact the Founder.");
  }
  await recordLoginAttempt(email, meta.ip, true);
  const session = await createSession(user.id, meta);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastSeenAt: new Date(), currentRoute: "/" } });
  await db.accessEvent.create({ data: { userId: user.id, email, type: "LOGIN", ip: meta.ip, detail: meta.userAgent?.slice(0, 200) } });
  await authAudit(user.id, "login", { email }, meta.ip);
  return { ...session, mustResetPassword: user.mustResetPassword, access: await accessibleSlugs(user.id) };
}

/** Login / logout / sign-up events also go to audit_logs (entity "auth"), next to access_events. */
export async function authAudit(userId: string | null, action: string, after: Record<string, unknown>, ip: string | null) {
  await db.$transaction((tx) => audit(tx, { actorId: userId, action, entity: "auth", entityId: userId, after, ip }));
}

/** Company slugs the user can enter right now (all of them for the Founder). */
export async function accessibleSlugs(userId: string): Promise<string[]> {
  const user = await db.user.findUnique({ where: { id: userId }, include: { memberships: { where: { isSuspended: false }, include: { company: { select: { slug: true } } } } } });
  if (!user) return [];
  if (user.systemRole === "FOUNDER_ADMIN") return (await db.company.findMany({ select: { slug: true } })).map((c) => c.slug);
  return user.memberships.map((m) => m.company.slug);
}

// ───────────── Self-service sign-up (allowlisted emails only) ─────────────

export const signupSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.string().email().max(320)),
    name: z.string().trim().min(2, "Enter your name").max(120),
    nameAr: z.string().trim().max(120).optional(),
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: "Passwords do not match", path: ["confirm"] });

/**
 * Create an account for an email that a company admin (or the Founder) has allowlisted.
 * Every pending, unexpired invite for the email becomes a membership with the approved role.
 */
export async function signup(input: unknown, meta: { ip: string; userAgent: string | null }) {
  assertRate(`signup:${meta.ip}`, 10, 15 * 60_000);
  const data = signupSchema.parse(input);
  const now = new Date();
  const invites = await db.accessInvite.findMany({ where: { email: data.email, status: "PENDING", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } });
  if (!invites.length) {
    await authAudit(null, "signup_denied", { email: data.email, reason: "not allowlisted" }, meta.ip);
    throw forbidden("This email is not on any company's access list. Ask a company admin to allow it, then try again.");
  }
  if (await db.user.findUnique({ where: { email: data.email } })) throw new HttpError(409, "An account with this email already exists. Sign in instead.");
  const passwordHash = await hashPassword(data.password);
  const user = await db.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { email: data.email, name: data.name, nameAr: data.nameAr || null, passwordHash } });
    for (const inv of invites) {
      const m = await tx.userCompanyMembership.create({ data: { userId: user.id, companyId: inv.companyId, role: inv.role } });
      await tx.accessInvite.update({ where: { id: inv.id }, data: { status: "ACCEPTED", acceptedAt: now, acceptedUserId: user.id } });
      await audit(tx, { actorId: user.id, companyId: inv.companyId, action: "signup", entity: "memberships", entityId: m.id, after: { ...m, email: user.email, inviteId: inv.id }, ip: meta.ip });
    }
    await tx.accessEvent.create({ data: { userId: user.id, email: user.email, type: "SIGNUP", ip: meta.ip, detail: meta.userAgent?.slice(0, 200) } });
    return user;
  });
  const session = await createSession(user.id, meta);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastSeenAt: new Date() } });
  await authAudit(user.id, "login", { email: user.email, via: "signup" }, meta.ip);
  return { ...session, access: await accessibleSlugs(user.id) };
}

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: passwordSchema,
    confirm: z.string(),
  })
  .refine((d) => d.newPassword === d.confirm, { message: "Passwords do not match", path: ["confirm"] })
  .refine((d) => d.newPassword !== d.currentPassword, { message: "Choose a new password", path: ["newPassword"] });

export async function changePassword(actor: Actor, input: unknown) {
  const data = changePasswordSchema.parse(input);
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (!(await verifyPassword(data.currentPassword, user.passwordHash))) throw badRequest("Current password is incorrect");
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: actor.id }, data: { passwordHash: await hashPassword(data.newPassword), mustResetPassword: false, passwordChangedAt: new Date() } });
    await tx.accessEvent.create({ data: { userId: actor.id, type: "PASSWORD_CHANGED", ip: actor.ip ?? null } });
    await audit(tx, { actorId: actor.id, action: "change_password", entity: "users", entityId: actor.id, ip: actor.ip });
  });
  // Keep the current session, drop all others.
  await revokeAllSessions(actor.id, actor.sessionId);
}
