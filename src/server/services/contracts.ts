import "server-only";
import { z } from "zod";
import { db } from "../db";
import { type Actor, type CompanyCtx } from "../context";
import { audit, serialize } from "../audit";
import { badRequest, forbidden, notFound } from "../errors";

function founderOnly(ctx: CompanyCtx) {
  if (ctx.role !== "FOUNDER_ADMIN") throw forbidden("Only the Founder can change contracts");
}

export const terminateSchema = z.object({ reason: z.string().min(3).max(2000), effectiveDate: z.coerce.date().optional() });

export async function terminateContract(ctx: CompanyCtx, id: string, input: unknown) {
  founderOnly(ctx);
  const { reason, effectiveDate } = terminateSchema.parse(input);
  return db.$transaction(async (tx) => {
    const before = await tx.contract.findFirst({ where: { id, companyId: ctx.company.id, deletedAt: null } });
    if (!before) throw notFound();
    if (before.status === "TERMINATED") throw badRequest("Contract already terminated");
    const when = effectiveDate ?? new Date();
    const after = await tx.contract.update({
      where: { id },
      data: { status: "TERMINATED", terminatedAt: when, terminationReason: reason, endDate: before.endDate && before.endDate < when ? before.endDate : when, renewalDate: null },
    });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "terminate", entity: "contracts", entityId: id, before, after, ip: ctx.actor.ip });
    return serialize(after);
  });
}

export const renewSchema = z.object({ newEndDate: z.coerce.date(), newRenewalDate: z.coerce.date().optional(), value: z.coerce.number().min(0).optional() });

export async function renewContract(ctx: CompanyCtx, id: string, input: unknown) {
  founderOnly(ctx);
  const data = renewSchema.parse(input);
  return db.$transaction(async (tx) => {
    const before = await tx.contract.findFirst({ where: { id, companyId: ctx.company.id, deletedAt: null } });
    if (!before) throw notFound();
    if (before.status === "TERMINATED") throw badRequest("Terminated contracts cannot be renewed");
    if (data.newEndDate <= (before.endDate ?? before.startDate)) throw badRequest("New end date must be after the current end date");
    const after = await tx.contract.update({
      where: { id },
      data: { status: "ACTIVE", endDate: data.newEndDate, renewalDate: data.newRenewalDate ?? null, ...(data.value !== undefined ? { value: data.value } : {}) },
    });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "renew", entity: "contracts", entityId: id, before, after, ip: ctx.actor.ip });
    return serialize(after);
  });
}

/** All contracts across companies, for the Founder Control Tower. */
export async function allContracts(actor: Actor, opts: { status?: string; type?: string } = {}) {
  if (!actor.isFounder) throw forbidden();
  const rows = await db.contract.findMany({
    where: {
      deletedAt: null,
      ...(opts.status ? { status: opts.status as never } : {}),
      ...(opts.type ? { type: opts.type as never } : {}),
    },
    include: { company: { select: { name: true, slug: true, color: true } } },
    orderBy: [{ renewalDate: "asc" }, { endDate: "asc" }],
  });
  return serialize(rows);
}
