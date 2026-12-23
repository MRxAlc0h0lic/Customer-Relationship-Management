import "server-only";
import { z } from "zod";
import { db } from "../db";
import { assertFounder, type Actor } from "../context";
import { audit, serialize } from "../audit";
import { badRequest, notFound } from "../errors";
import { generateTempPassword, hashPassword, passwordSchema } from "../auth/password";
import { revokeAllSessions } from "../auth/session";
import { ROLES } from "@/lib/rbac";

export const LIVE_WINDOW_MS = 2 * 60 * 1000;

// ───────────── Users ─────────────

export async function listUsers(actor: Actor) {
  assertFounder(actor);
  const users = await db.user.findMany({
    where: { deletedAt: null },
    include: { memberships: { include: { company: { select: { name: true, slug: true } } } } },
    orderBy: [{ systemRole: "asc" }, { name: "asc" }],
  });
  return serialize(users);
}

const membershipInput = z.object({
  companyId: z.string().min(1),
  role: z.enum(ROLES as [string, ...string[]]),
  canViewContracts: z.boolean().default(false),
});

export const createUserSchema = z.object({
  email: z.string().email().transform((s) => s.toLowerCase()),
  name: z.string().min(2).max(120),
  nameAr: z.string().max(120).optional(),
  password: passwordSchema.optional(),
  memberships: z.array(membershipInput).default([]),
});

export async function createUser(actor: Actor, input: unknown) {
  assertFounder(actor);
  const data = createUserSchema.parse(input);
  const tempPassword = data.password ?? generateTempPassword();
  return db.$transaction(async (tx) => {
    const exists = await tx.user.findUnique({ where: { email: data.email } });
    if (exists) throw badRequest("A user with this email already exists");
    const user = await tx.user.create({
      data: {
        email: data.email,
        name: data.name,
        nameAr: data.nameAr,
        passwordHash: await hashPassword(tempPassword),
        mustResetPassword: !data.password,
        memberships: { create: data.memberships.map((m) => ({ companyId: m.companyId, role: m.role as never, canViewContracts: m.canViewContracts })) },
      },
      include: { memberships: true },
    });
    await audit(tx, { actorId: actor.id, action: "create", entity: "users", entityId: user.id, after: user, ip: actor.ip });
    return { user: serialize(user), tempPassword: data.password ? null : tempPassword };
  });
}

export const updateUserSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  nameAr: z.string().max(120).nullable().optional(),
  isSuspended: z.boolean().optional(),
  suspendedReason: z.string().max(500).nullable().optional(),
  mustResetPassword: z.boolean().optional(),
});

export async function updateUser(actor: Actor, userId: string, input: unknown) {
  assertFounder(actor);
  const data = updateUserSchema.parse(input);
  if (userId === actor.id && data.isSuspended) throw badRequest("You cannot suspend yourself");
  const result = await db.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!before) throw notFound();
    if (before.systemRole === "FOUNDER_ADMIN" && data.isSuspended) throw badRequest("The Founder account cannot be suspended");
    const after = await tx.user.update({ where: { id: userId }, data });
    const action = data.isSuspended === true ? "suspend" : data.isSuspended === false && before.isSuspended ? "unsuspend" : "update";
    await audit(tx, { actorId: actor.id, action, entity: "users", entityId: userId, before, after, ip: actor.ip });
    return after;
  });
  // Suspension and forced reset take effect immediately: kill live sessions.
  if (data.isSuspended || data.mustResetPassword) await revokeAllSessions(userId);
  return serialize(result);
}

export async function resetPassword(actor: Actor, userId: string, input: { password?: string }) {
  assertFounder(actor);
  const password = input.password ? passwordSchema.parse(input.password) : generateTempPassword();
  await db.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!before) throw notFound();
    const after = await tx.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(password), mustResetPassword: true, passwordChangedAt: new Date() },
    });
    await audit(tx, { actorId: actor.id, action: "reset_password", entity: "users", entityId: userId, before: { mustResetPassword: before.mustResetPassword }, after: { mustResetPassword: after.mustResetPassword }, ip: actor.ip });
  });
  await revokeAllSessions(userId);
  return { tempPassword: password };
}

export async function deleteUser(actor: Actor, userId: string) {
  assertFounder(actor);
  if (userId === actor.id) throw badRequest("You cannot delete yourself");
  await db.$transaction(async (tx) => {
    const before = await tx.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!before) throw notFound();
    // A founder-level account may be removed only while another active founder remains.
    if (before.systemRole === "FOUNDER_ADMIN") {
      const others = await tx.user.count({ where: { systemRole: "FOUNDER_ADMIN", deletedAt: null, isSuspended: false, id: { not: userId } } });
      if (others === 0) throw badRequest("The last founder account cannot be deleted");
    }
    const after = await tx.user.update({ where: { id: userId }, data: { deletedAt: new Date(), isSuspended: true } });
    await audit(tx, { actorId: actor.id, action: "delete", entity: "users", entityId: userId, before, after, ip: actor.ip });
  });
  await revokeAllSessions(userId);
  return { ok: true };
}

export const membershipUpsertSchema = z.object({
  role: z.enum(ROLES as [string, ...string[]]),
  canViewContracts: z.boolean().optional(),
  isSuspended: z.boolean().optional(),
  pausedOperations: z.boolean().optional(),
});

export async function upsertMembership(actor: Actor, userId: string, companyId: string, input: unknown) {
  assertFounder(actor);
  const data = membershipUpsertSchema.parse(input);
  return db.$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id: userId, deletedAt: null } });
    const company = await tx.company.findUnique({ where: { id: companyId } });
    if (!user || !company) throw notFound();
    const before = await tx.userCompanyMembership.findUnique({ where: { userId_companyId: { userId, companyId } } });
    const after = await tx.userCompanyMembership.upsert({
      where: { userId_companyId: { userId, companyId } },
      create: { userId, companyId, role: data.role as never, canViewContracts: data.canViewContracts ?? false, isSuspended: data.isSuspended ?? false, pausedOperations: data.pausedOperations ?? false },
      update: { role: data.role as never, ...(data.canViewContracts !== undefined ? { canViewContracts: data.canViewContracts } : {}), ...(data.isSuspended !== undefined ? { isSuspended: data.isSuspended } : {}), ...(data.pausedOperations !== undefined ? { pausedOperations: data.pausedOperations } : {}) },
    });
    const action = before ? (before.pausedOperations !== after.pausedOperations ? (after.pausedOperations ? "pause_member" : "resume_member") : "update") : "create";
    await audit(tx, { actorId: actor.id, companyId, action, entity: "memberships", entityId: after.id, before, after, ip: actor.ip });
    return serialize(after);
  });
}

export async function removeMembership(actor: Actor, userId: string, companyId: string) {
  assertFounder(actor);
  await db.$transaction(async (tx) => {
    const before = await tx.userCompanyMembership.findUnique({ where: { userId_companyId: { userId, companyId } } });
    if (!before) throw notFound();
    await tx.userCompanyMembership.delete({ where: { id: before.id } });
    await audit(tx, { actorId: actor.id, companyId, action: "delete", entity: "memberships", entityId: before.id, before, after: null, ip: actor.ip });
  });
  return { ok: true };
}

// ───────────── Operations pause ─────────────

export const pauseSchema = z.object({ paused: z.boolean(), reason: z.string().max(500).optional() });

export async function setCompanyPaused(actor: Actor, companyId: string, input: unknown) {
  assertFounder(actor);
  const { paused, reason } = pauseSchema.parse(input);
  return db.$transaction(async (tx) => {
    const before = await tx.company.findUnique({ where: { id: companyId } });
    if (!before) throw notFound();
    const after = await tx.company.update({
      where: { id: companyId },
      data: { operationsPaused: paused, pausedReason: paused ? (reason ?? null) : null, pausedAt: paused ? new Date() : null },
    });
    await audit(tx, { actorId: actor.id, companyId, action: paused ? "pause_operations" : "resume_operations", entity: "companies", entityId: companyId, before, after, ip: actor.ip });
    return serialize(after);
  });
}

// ───────────── Control Tower overview ─────────────

export async function controlTower(actor: Actor) {
  assertFounder(actor);
  const now = new Date();
  const liveSince = new Date(now.getTime() - LIVE_WINDOW_MS);
  const in30 = new Date(now.getTime() + 30 * 86400000);
  const since7 = new Date(now.getTime() - 7 * 86400000);
  const companies = await db.company.findMany({ orderBy: { createdAt: "asc" } });

  const perCompany = await Promise.all(
    companies.map(async (c) => {
      const [openDeals, wonDeals, leads, overdue, prActive, members, live, coverage] = await Promise.all([
        db.deal.aggregate({ where: { companyId: c.id, status: "OPEN", deletedAt: null }, _sum: { value: true }, _count: true }),
        db.deal.aggregate({ where: { companyId: c.id, status: "WON", deletedAt: null }, _sum: { value: true }, _count: true }),
        db.lead.count({ where: { companyId: c.id, deletedAt: null, status: { in: ["NEW", "CONTACTED", "QUALIFIED"] } } }),
        db.activity.count({ where: { companyId: c.id, deletedAt: null, status: "OPEN", dueAt: { lt: now } } }),
        db.prCampaign.count({ where: { companyId: c.id, deletedAt: null, status: "ACTIVE" } }),
        db.userCompanyMembership.count({ where: { companyId: c.id } }),
        db.user.count({ where: { currentCompanyId: c.id, lastSeenAt: { gte: liveSince }, deletedAt: null } }),
        db.prCoverage.aggregate({ where: { companyId: c.id, deletedAt: null }, _sum: { reach: true }, _count: true }),
      ]);
      return {
        id: c.id,
        slug: c.slug,
        name: c.name,
        nameAr: c.nameAr,
        color: c.color,
        operationsPaused: c.operationsPaused,
        pausedReason: c.pausedReason,
        pipelineValue: Number(openDeals._sum.value ?? 0),
        openDeals: openDeals._count,
        wonValue: Number(wonDeals._sum.value ?? 0),
        wonDeals: wonDeals._count,
        activeLeads: leads,
        overdueTasks: overdue,
        activePrCampaigns: prActive,
        coverageItems: coverage._count,
        coverageReach: coverage._sum.reach ?? 0,
        members,
        liveUsers: live,
      };
    }),
  );

  const [liveUsers, expiring, failedLogins, suspended, frozen, recentAudit] = await Promise.all([
    db.user.findMany({
      where: { lastSeenAt: { gte: liveSince }, deletedAt: null },
      select: { id: true, name: true, email: true, systemRole: true, lastSeenAt: true, currentRoute: true, currentCompanyId: true },
      orderBy: { lastSeenAt: "desc" },
    }),
    db.contract.findMany({
      where: { deletedAt: null, status: { in: ["ACTIVE", "SUSPENDED"] }, OR: [{ renewalDate: { lte: in30 } }, { endDate: { lte: in30 } }] },
      include: { company: { select: { name: true, slug: true } } },
      orderBy: { endDate: "asc" },
      take: 20,
    }),
    db.accessEvent.count({ where: { type: "LOGIN_FAILED", createdAt: { gte: new Date(now.getTime() - 86400000) } } }),
    db.user.count({ where: { isSuspended: true, deletedAt: null } }),
    Promise.all([
      db.deal.count({ where: { isFrozen: true, deletedAt: null } }),
      db.prCampaign.count({ where: { isFrozen: true, deletedAt: null } }),
      db.event.count({ where: { isFrozen: true, deletedAt: null } }),
      db.cohort.count({ where: { isFrozen: true, deletedAt: null } }),
      db.creativeBrief.count({ where: { isFrozen: true, deletedAt: null } }),
      db.marketingCampaign.count({ where: { isFrozen: true, deletedAt: null } }),
    ]).then((xs) => xs.reduce((a, b) => a + b, 0)),
    db.auditLog.findMany({ where: { createdAt: { gte: since7 } }, orderBy: { createdAt: "desc" }, take: 15, include: { actor: { select: { name: true } }, company: { select: { name: true } } } }),
  ]);

  const companyName = Object.fromEntries(companies.map((c) => [c.id, c.name]));
  const alerts: { level: "critical" | "warning" | "info"; message: string; href?: string }[] = [];
  for (const c of expiring) {
    const d = c.endDate ?? c.renewalDate;
    alerts.push({
      level: d && d < now ? "critical" : "warning",
      message: `${c.type.toLowerCase()} contract "${c.title}" (${c.company.name}) ${d && d < now ? "has passed its end date" : "renews/ends"} ${d ? d.toISOString().slice(0, 10) : ""}`,
      href: `/c/${c.company.slug}/contracts`,
    });
  }
  for (const c of perCompany) {
    if (c.operationsPaused) alerts.push({ level: "warning", message: `${c.name} operations are paused${c.pausedReason ? ` — ${c.pausedReason}` : ""}` });
    if (c.overdueTasks > 0) alerts.push({ level: c.overdueTasks > 5 ? "critical" : "info", message: `${c.name}: ${c.overdueTasks} overdue task(s)`, href: `/c/${c.slug}/tasks?bucket=overdue` });
  }
  if (failedLogins >= 5) alerts.push({ level: "critical", message: `${failedLogins} failed logins in the last 24h`, href: "/control-tower/access" });

  return serialize({
    totals: {
      pipelineValue: perCompany.reduce((a, c) => a + c.pipelineValue, 0),
      wonValue: perCompany.reduce((a, c) => a + c.wonValue, 0),
      activeLeads: perCompany.reduce((a, c) => a + c.activeLeads, 0),
      overdueTasks: perCompany.reduce((a, c) => a + c.overdueTasks, 0),
      liveUsers: liveUsers.length,
      suspendedUsers: suspended,
      frozenRecords: frozen,
      failedLogins24h: failedLogins,
    },
    companies: perCompany,
    liveUsers: liveUsers.map((u) => ({ ...u, companyName: u.currentCompanyId ? companyName[u.currentCompanyId] : null })),
    alerts,
    recentAudit,
  });
}

export async function liveUsers(actor: Actor) {
  assertFounder(actor);
  const users = await db.user.findMany({
    where: { lastSeenAt: { gte: new Date(Date.now() - LIVE_WINDOW_MS) }, deletedAt: null },
    select: { id: true, name: true, email: true, lastSeenAt: true, currentRoute: true, currentCompanyId: true },
    orderBy: { lastSeenAt: "desc" },
  });
  return serialize(users);
}

export async function accessEvents(actor: Actor, opts: { page?: number } = {}) {
  assertFounder(actor);
  const page = Math.max(opts.page ?? 1, 1);
  const [rows, total] = await Promise.all([
    db.accessEvent.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * 100, take: 100, include: { user: { select: { name: true } } } }),
    db.accessEvent.count(),
  ]);
  return serialize({ rows, total, page });
}

/** Frozen records across every company (for the Founder's freeze board). */
export async function frozenRecords(actor: Actor) {
  assertFounder(actor);
  const pick = { id: true, companyId: true, frozenAt: true } as const;
  const [deals, prc, events, cohorts, briefs, campaigns] = await Promise.all([
    db.deal.findMany({ where: { isFrozen: true, deletedAt: null }, select: { ...pick, title: true } }),
    db.prCampaign.findMany({ where: { isFrozen: true, deletedAt: null }, select: { ...pick, name: true } }),
    db.event.findMany({ where: { isFrozen: true, deletedAt: null }, select: { ...pick, name: true } }),
    db.cohort.findMany({ where: { isFrozen: true, deletedAt: null }, select: { ...pick, name: true } }),
    db.creativeBrief.findMany({ where: { isFrozen: true, deletedAt: null }, select: { ...pick, title: true } }),
    db.marketingCampaign.findMany({ where: { isFrozen: true, deletedAt: null }, select: { ...pick, name: true } }),
  ]);
  const t = (key: string, rows: { id: string; companyId: string; frozenAt: Date | null; title?: string; name?: string }[]) =>
    rows.map((r) => ({ resource: key, id: r.id, companyId: r.companyId, title: r.title ?? r.name ?? r.id, frozenAt: r.frozenAt }));
  return serialize([...t("deals", deals), ...t("pr-campaigns", prc), ...t("events", events), ...t("cohorts", cohorts), ...t("briefs", briefs), ...t("campaigns", campaigns)]);
}
