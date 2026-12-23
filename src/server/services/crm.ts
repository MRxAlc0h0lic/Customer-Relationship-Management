import "server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { assertCan, assertNotPaused, assertOwnership, type CompanyCtx } from "../context";
import { audit, serialize } from "../audit";
import { badRequest, notFound } from "../errors";

// ───────────── Pipelines & stages ─────────────

export async function getBoard(ctx: CompanyCtx, pipelineId?: string) {
  assertCan(ctx, "crm", "read");
  const pipelines = await db.pipeline.findMany({
    where: { companyId: ctx.company.id, deletedAt: null },
    include: { stages: { orderBy: { order: "asc" } } },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines[0];
  if (!pipeline) return { pipelines: [], pipeline: null, deals: [] };
  const deals = await db.deal.findMany({
    where: { companyId: ctx.company.id, pipelineId: pipeline.id, deletedAt: null },
    include: { contact: { select: { firstName: true, lastName: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const owners = await db.user.findMany({ where: { id: { in: deals.map((d) => d.ownerId).filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const ownerName = Object.fromEntries(owners.map((o) => [o.id, o.name]));
  return serialize({
    pipelines: pipelines.map((p) => ({ id: p.id, name: p.name, isDefault: p.isDefault })),
    pipeline,
    deals: deals.map((d) => ({ ...d, ownerName: d.ownerId ? ownerName[d.ownerId] : null })),
  });
}

const stageSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(80),
  probability: z.coerce.number().int().min(0).max(100).default(0),
  isWon: z.boolean().default(false),
  isLost: z.boolean().default(false),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#38bdf8"),
});

export const pipelineSchema = z.object({
  name: z.string().min(1).max(80),
  isDefault: z.boolean().default(false),
  stages: z.array(stageSchema).min(2).max(20),
});

export async function savePipeline(ctx: CompanyCtx, input: unknown, pipelineId?: string) {
  assertCan(ctx, "settings", "update");
  assertNotPaused(ctx);
  const data = pipelineSchema.parse(input);
  if (data.stages.filter((s) => s.isWon).length > 1 || data.stages.filter((s) => s.isLost).length > 1) throw badRequest("At most one won and one lost stage");
  return db.$transaction(async (tx) => {
    let before = null;
    if (pipelineId) {
      before = await tx.pipeline.findFirst({ where: { id: pipelineId, companyId: ctx.company.id, deletedAt: null }, include: { stages: true } });
      if (!before) throw notFound();
    }
    if (data.isDefault) await tx.pipeline.updateMany({ where: { companyId: ctx.company.id }, data: { isDefault: false } });
    const pipeline = pipelineId
      ? await tx.pipeline.update({ where: { id: pipelineId }, data: { name: data.name, isDefault: data.isDefault } })
      : await tx.pipeline.create({ data: { companyId: ctx.company.id, name: data.name, isDefault: data.isDefault } });
    const keep: string[] = [];
    for (const [i, s] of data.stages.entries()) {
      const existing = s.id && before?.stages.find((x) => x.id === s.id);
      const row = existing
        ? await tx.pipelineStage.update({ where: { id: existing.id }, data: { name: s.name, order: i, probability: s.probability, isWon: s.isWon, isLost: s.isLost, color: s.color } })
        : await tx.pipelineStage.create({ data: { pipelineId: pipeline.id, name: s.name, order: i, probability: s.probability, isWon: s.isWon, isLost: s.isLost, color: s.color } });
      keep.push(row.id);
    }
    const removed = before?.stages.filter((s) => !keep.includes(s.id)) ?? [];
    for (const s of removed) {
      // Move deals from removed stages to the first remaining stage.
      await tx.deal.updateMany({ where: { stageId: s.id }, data: { stageId: keep[0] } });
      await tx.pipelineStage.delete({ where: { id: s.id } });
    }
    const after = await tx.pipeline.findUnique({ where: { id: pipeline.id }, include: { stages: { orderBy: { order: "asc" } } } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: pipelineId ? "update" : "create", entity: "pipelines", entityId: pipeline.id, before, after, ip: ctx.actor.ip });
    return serialize(after);
  });
}

export async function deletePipeline(ctx: CompanyCtx, pipelineId: string) {
  assertCan(ctx, "settings", "update");
  assertNotPaused(ctx);
  return db.$transaction(async (tx) => {
    const p = await tx.pipeline.findFirst({ where: { id: pipelineId, companyId: ctx.company.id, deletedAt: null } });
    if (!p) throw notFound();
    const open = await tx.deal.count({ where: { pipelineId, deletedAt: null } });
    if (open) throw badRequest(`Pipeline still has ${open} deals; move them first`);
    await tx.pipeline.update({ where: { id: pipelineId }, data: { deletedAt: new Date(), isDefault: false } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "delete", entity: "pipelines", entityId: pipelineId, before: p, after: null, ip: ctx.actor.ip });
    return { ok: true };
  });
}

// ───────────── Lead conversion ─────────────

export async function convertLead(ctx: CompanyCtx, leadId: string, input: { value?: number; pipelineId?: string }) {
  assertCan(ctx, "crm", "create");
  assertNotPaused(ctx);
  return db.$transaction(async (tx) => {
    const lead = await tx.lead.findFirst({ where: { id: leadId, companyId: ctx.company.id, deletedAt: null } });
    if (!lead) throw notFound();
    assertOwnership(ctx, lead as never, ["ownerId", "createdById"]);
    if (lead.status === "CONVERTED") throw badRequest("Lead already converted");
    const pipeline = await tx.pipeline.findFirst({
      where: { companyId: ctx.company.id, deletedAt: null, ...(input.pipelineId ? { id: input.pipelineId } : {}) },
      include: { stages: { orderBy: { order: "asc" }, take: 1 } },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    if (!pipeline || !pipeline.stages[0]) throw badRequest("No pipeline available");
    const deal = await tx.deal.create({
      data: {
        companyId: ctx.company.id,
        pipelineId: pipeline.id,
        stageId: pipeline.stages[0].id,
        contactId: lead.contactId,
        title: lead.title,
        value: input.value ?? 0,
        ownerId: lead.ownerId ?? ctx.actor.id,
        customFields: (lead.customFields ?? {}) as Prisma.InputJsonValue,
        createdById: ctx.actor.id,
      },
    });
    const after = await tx.lead.update({ where: { id: lead.id }, data: { status: "CONVERTED", convertedDealId: deal.id } });
    if (lead.contactId) {
      await tx.companyContact.updateMany({ where: { companyId: ctx.company.id, contactId: lead.contactId, relationship: "LEAD" }, data: { relationship: "CLIENT" } });
    }
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "create", entity: "deals", entityId: deal.id, after: deal, ip: ctx.actor.ip });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "convert", entity: "leads", entityId: lead.id, before: lead, after, ip: ctx.actor.ip });
    return serialize({ lead: after, deal });
  });
}

// ───────────── Custom fields ─────────────

export const customFieldSchema = z.object({
  entity: z.enum(["contacts", "leads", "deals"]),
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "lowercase letters, digits and underscores"),
  label: z.string().min(1).max(80),
  type: z.enum(["TEXT", "NUMBER", "DATE", "SELECT", "BOOLEAN"]),
  options: z.array(z.string().min(1).max(60)).max(50).default([]),
  required: z.boolean().default(false),
  order: z.coerce.number().int().default(0),
});

export async function listCustomFields(ctx: CompanyCtx, entity?: string) {
  assertCan(ctx, "crm", "read");
  return db.customFieldDef.findMany({ where: { companyId: ctx.company.id, ...(entity ? { entity } : {}) }, orderBy: [{ entity: "asc" }, { order: "asc" }] });
}

export async function createCustomField(ctx: CompanyCtx, input: unknown) {
  assertCan(ctx, "settings", "update");
  assertNotPaused(ctx);
  const data = customFieldSchema.parse(input);
  if (data.type === "SELECT" && !data.options.length) throw badRequest("Select fields need options");
  return db.$transaction(async (tx) => {
    const row = await tx.customFieldDef.create({ data: { ...data, companyId: ctx.company.id } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "create", entity: "custom_fields", entityId: row.id, after: row, ip: ctx.actor.ip });
    return row;
  });
}

export async function deleteCustomField(ctx: CompanyCtx, id: string) {
  assertCan(ctx, "settings", "update");
  assertNotPaused(ctx);
  return db.$transaction(async (tx) => {
    const row = await tx.customFieldDef.findFirst({ where: { id, companyId: ctx.company.id } });
    if (!row) throw notFound();
    await tx.customFieldDef.delete({ where: { id } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "delete", entity: "custom_fields", entityId: id, before: row, after: null, ip: ctx.actor.ip });
    return { ok: true };
  });
}

// ───────────── Members (for assignee pickers) ─────────────

export async function listMembers(ctx: CompanyCtx) {
  const rows = await db.userCompanyMembership.findMany({
    where: { companyId: ctx.company.id, user: { deletedAt: null } },
    include: { user: { select: { id: true, name: true, email: true, isSuspended: true, lastSeenAt: true } } },
    orderBy: { role: "asc" },
  });
  return rows.map((m) => ({
    id: m.user.id,
    name: m.user.name,
    email: ctx.role === "VIEWER" ? null : m.user.email,
    role: m.role,
    isSuspended: m.user.isSuspended || m.isSuspended,
    pausedOperations: m.pausedOperations,
    lastSeenAt: m.user.lastSeenAt,
  }));
}
