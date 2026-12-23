import "server-only";
import { z } from "zod";

import { db } from "../db";
import { assertFounder, type Actor, type CompanyCtx } from "../context";
import { audit, serialize } from "../audit";
import { HttpError, badRequest, forbidden, notFound } from "../errors";
import { generateTempPassword, hashPassword, passwordSchema } from "../auth/password";
import { revokeAllSessions } from "../auth/session";

/**
 * Per-company access management for Company Admins (and the Founder):
 * the email allowlist / invites, enabling and disabling members, roles and password resets.
 * Everything is scoped to `ctx.company` and written to the audit log.
 */

const ROLES = ["COMPANY_ADMIN", "LEADER", "SALES", "ORGANIZER", "VIEWER"] as const;
const email = z.string().trim().toLowerCase().pipe(z.string().email().max(320));

export function assertAccessAdmin(ctx: CompanyCtx) {
  if (ctx.role !== "FOUNDER_ADMIN" && ctx.role !== "COMPANY_ADMIN") throw forbidden("Only company admins manage access");
}

const isFounderCtx = (ctx: CompanyCtx) => ctx.role === "FOUNDER_ADMIN";

export async function listCompanyAccess(ctx: CompanyCtx) {
  assertAccessAdmin(ctx);
  const [members, invites] = await Promise.all([
    db.userCompanyMembership.findMany({
      where: { companyId: ctx.company.id, user: { deletedAt: null } },
      include: { user: { select: { id: true, email: true, name: true, nameAr: true, isSuspended: true, lastLoginAt: true, systemRole: true, _count: { select: { memberships: true } } } } },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    }),
    db.accessInvite.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 500 }),
  ]);
  return {
    members: members.map((m) => ({
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
      nameAr: m.user.nameAr,
      role: m.role,
      isSuspended: m.isSuspended,
      pausedOperations: m.pausedOperations,
      accountSuspended: m.user.isSuspended,
      lastLoginAt: m.user.lastLoginAt?.toISOString() ?? null,
      otherCompanies: m.user._count.memberships - 1,
    })),
    invites: serialize(invites),
    canPause: isFounderCtx(ctx),
  };
}

export const grantSchema = z.object({
  email,
  role: z.enum(ROLES),
  note: z.string().trim().max(300).optional(),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional(),
});

/**
 * Allow an email into this company. An existing account gets the membership straight away;
 * a new email becomes a PENDING invite that unlocks self-service sign-up.
 */
export async function grantAccess(ctx: CompanyCtx, input: unknown) {
  assertAccessAdmin(ctx);
  const data = grantSchema.parse(input);
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { email: data.email } });
    if (user?.deletedAt) throw new HttpError(409, "This account was deleted. Ask the Founder to restore it.");
    if (user) {
      if (user.systemRole === "FOUNDER_ADMIN") throw badRequest("The Founder already has access to every company");
      const existing = await tx.userCompanyMembership.findUnique({ where: { userId_companyId: { userId: user.id, companyId: ctx.company.id } } });
      if (existing) throw new HttpError(409, `${user.email} is already a member of ${ctx.company.name}`);
      const m = await tx.userCompanyMembership.create({ data: { userId: user.id, companyId: ctx.company.id, role: data.role } });
      await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "grant_access", entity: "memberships", entityId: m.id, after: { ...m, email: user.email }, ip: ctx.actor.ip });
      return { kind: "membership" as const, email: user.email };
    }
    const before = await tx.accessInvite.findUnique({ where: { companyId_email: { companyId: ctx.company.id, email: data.email } } });
    const values = {
      role: data.role,
      status: "PENDING" as const,
      note: data.note ?? null,
      invitedById: ctx.actor.id,
      expiresAt: data.expiresInDays ? new Date(Date.now() + data.expiresInDays * 86400000) : null,
      revokedAt: null,
      revokedById: null,
      acceptedAt: null,
      acceptedUserId: null,
    };
    const invite = before
      ? await tx.accessInvite.update({ where: { id: before.id }, data: values })
      : await tx.accessInvite.create({ data: { companyId: ctx.company.id, email: data.email, ...values } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: before ? "reinvite" : "invite", entity: "access-invites", entityId: invite.id, before, after: invite, ip: ctx.actor.ip });
    return { kind: "invite" as const, email: invite.email };
  });
}

export async function revokeInvite(ctx: CompanyCtx, inviteId: string) {
  assertAccessAdmin(ctx);
  return db.$transaction(async (tx) => {
    const before = await tx.accessInvite.findFirst({ where: { id: inviteId, companyId: ctx.company.id } });
    if (!before) throw notFound();
    if (before.status !== "PENDING") throw badRequest(`This invite is already ${before.status.toLowerCase()}`);
    const after = await tx.accessInvite.update({ where: { id: inviteId }, data: { status: "REVOKED", revokedAt: new Date(), revokedById: ctx.actor.id } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "revoke_invite", entity: "access-invites", entityId: inviteId, before, after, ip: ctx.actor.ip });
    return serialize(after);
  });
}

/** Load a member of this company and enforce who may change them. */
async function loadMember(ctx: CompanyCtx, userId: string) {
  const m = await db.userCompanyMembership.findUnique({
    where: { userId_companyId: { userId, companyId: ctx.company.id } },
    include: { user: { include: { memberships: { select: { companyId: true } } } } },
  });
  if (!m || m.user.deletedAt) throw notFound("Member not found");
  if (!isFounderCtx(ctx)) {
    if (userId === ctx.actor.id) throw forbidden("You cannot change your own access. Ask the Founder or another admin.");
    if (m.role === "COMPANY_ADMIN") throw forbidden("Only the Founder can change another company admin");
  }
  return m;
}

export const memberUpdateSchema = z.object({
  role: z.enum(ROLES).optional(),
  isSuspended: z.boolean().optional(),
  pausedOperations: z.boolean().optional(),
});

export async function updateMember(ctx: CompanyCtx, userId: string, input: unknown) {
  assertAccessAdmin(ctx);
  const data = memberUpdateSchema.parse(input);
  if (data.pausedOperations !== undefined && !isFounderCtx(ctx)) throw forbidden("Only the Founder pauses a member's operations");
  if (data.role === "COMPANY_ADMIN" && !isFounderCtx(ctx)) {
    // Company admins may invite new admins, but promoting existing members stays with the Founder.
    throw forbidden("Only the Founder can promote a member to company admin");
  }
  const m = await loadMember(ctx, userId);
  const after = await db.$transaction(async (tx) => {
    const after = await tx.userCompanyMembership.update({ where: { id: m.id }, data });
    const action = data.isSuspended === true ? "disable_access" : data.isSuspended === false ? "enable_access" : "update_access";
    const { user: _u, ...before } = m;
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action, entity: "memberships", entityId: m.id, before: { ...before, email: m.user.email }, after: { ...after, email: m.user.email }, ip: ctx.actor.ip });
    return after;
  });
  return serialize(after);
}

export async function revokeMember(ctx: CompanyCtx, userId: string) {
  assertAccessAdmin(ctx);
  const m = await loadMember(ctx, userId);
  await db.$transaction(async (tx) => {
    await tx.userCompanyMembership.delete({ where: { id: m.id } });
    const { user: _u, ...before } = m;
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "revoke_access", entity: "memberships", entityId: m.id, before: { ...before, email: m.user.email }, after: null, ip: ctx.actor.ip });
  });
  // Without any membership left the account cannot do anything; end its sessions too.
  if (m.user.memberships.length === 1 && m.user.systemRole !== "FOUNDER_ADMIN") await revokeAllSessions(userId);
  return { ok: true };
}

export const setPasswordSchema = z.object({ password: passwordSchema.optional() });

/**
 * Set or generate a password for a member. The member must change it at next sign-in.
 * A company admin can only do this for accounts that belong to their company alone, so they
 * can never take over an account that also opens another company.
 */
export async function setMemberPassword(ctx: CompanyCtx, userId: string, input: unknown) {
  assertAccessAdmin(ctx);
  const { password } = setPasswordSchema.parse(input ?? {});
  const m = await loadMember(ctx, userId);
  if (m.user.systemRole === "FOUNDER_ADMIN") throw forbidden("The Founder's password cannot be reset here");
  if (!isFounderCtx(ctx) && m.user.memberships.some((x) => x.companyId !== ctx.company.id)) {
    throw forbidden("This person also belongs to other companies. Only the Founder can reset their password.");
  }
  const temp = password ?? generateTempPassword();
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(temp), mustResetPassword: true, passwordChangedAt: new Date() } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: password ? "set_password" : "reset_password", entity: "users", entityId: userId, after: { email: m.user.email, mustResetPassword: true }, ip: ctx.actor.ip });
  });
  await revokeAllSessions(userId);
  return { temporaryPassword: password ? null : temp };
}

// ───────────── Founder: global overview ─────────────

export async function listAllInvites(actor: Actor) {
  assertFounder(actor);
  const rows = await db.accessInvite.findMany({ include: { company: { select: { name: true, slug: true, color: true } } }, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 1000 });
  return serialize(rows);
}

