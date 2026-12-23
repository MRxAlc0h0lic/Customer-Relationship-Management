import "server-only";
import { z } from "zod";
import { db } from "../db";
import { forbidden } from "../errors";
import { serialize } from "../audit";
import type { Actor, CompanyCtx } from "../context";

export const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  entity: z.string().max(60).optional(),
  action: z.string().max(60).optional(),
  actorId: z.string().max(64).optional(),
  entityId: z.string().max(64).optional(),
  companyId: z.string().max(64).optional(),
});

async function query(where: Record<string, unknown>, page: number) {
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * 50,
      take: 50,
      include: { actor: { select: { name: true, email: true } }, company: { select: { name: true, slug: true } } },
    }),
    db.auditLog.count({ where }),
  ]);
  return serialize({ rows, total, page, pageSize: 50 });
}

function filters(q: z.infer<typeof auditQuerySchema>) {
  return {
    ...(q.entity ? { entity: q.entity } : {}),
    ...(q.action ? { action: q.action } : {}),
    ...(q.actorId ? { actorId: q.actorId } : {}),
    ...(q.entityId ? { entityId: q.entityId } : {}),
  };
}

/** Founder: all audit entries (optionally filtered by company). */
export async function globalAudit(actor: Actor, input: unknown) {
  if (!actor.isFounder) throw forbidden();
  const q = auditQuerySchema.parse(input);
  return query({ ...filters(q), ...(q.companyId ? { companyId: q.companyId } : {}) }, q.page);
}

/** Company admins: audit entries of their company only. Contract diffs are hidden unless permitted. */
export async function companyAudit(ctx: CompanyCtx, input: unknown) {
  if (ctx.role !== "FOUNDER_ADMIN" && ctx.role !== "COMPANY_ADMIN") throw forbidden("Only admins can view the audit log");
  const q = auditQuerySchema.parse(input);
  const where: Record<string, unknown> = { ...filters(q), companyId: ctx.company.id };
  if (!ctx.canViewContracts) where.NOT = { entity: "contracts" };
  return query(where, q.page);
}

// ───────────── Presence ─────────────

export const heartbeatSchema = z.object({ route: z.string().max(300), companyId: z.string().max(64).nullable().optional() });

export async function heartbeat(actor: Actor, input: unknown) {
  const { route, companyId } = heartbeatSchema.parse(input);
  // Only record a company the user can actually enter.
  const allowed = companyId && (actor.isFounder || actor.memberships.some((m) => m.companyId === companyId && !m.isSuspended));
  await db.user.update({
    where: { id: actor.id },
    data: { lastSeenAt: new Date(), currentRoute: route, currentCompanyId: allowed ? companyId : null },
  });
}
