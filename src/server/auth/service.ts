import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { badRequest, unauthorized } from "../errors";
import { hashPassword, passwordSchema, verifyPassword } from "./password";
import { assertLoginAllowed, recordLoginAttempt } from "./rate-limit";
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
    throw unauthorized("Invalid email or password");
  }
  if (user.isSuspended) {
    await recordLoginAttempt(email, meta.ip, false);
    await db.accessEvent.create({ data: { userId: user.id, email, type: "LOGIN_FAILED", ip: meta.ip, detail: "suspended" } });
    throw unauthorized("This account is suspended. Contact the Founder.");
  }
  await recordLoginAttempt(email, meta.ip, true);
  const session = await createSession(user.id, meta);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastSeenAt: new Date(), currentRoute: "/" } });
  await db.accessEvent.create({ data: { userId: user.id, email, type: "LOGIN", ip: meta.ip, detail: meta.userAgent?.slice(0, 200) } });
  return { ...session, mustResetPassword: user.mustResetPassword };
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
