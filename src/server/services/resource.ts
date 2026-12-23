import "server-only";
import { db, type Tx } from "../db";
import { assertCan, assertNotPaused, assertOwnership, type CompanyCtx } from "../context";
import { audit, serialize } from "../audit";
import { badRequest, forbidden, locked, notFound } from "../errors";
import { buildSchema, validateCustomFields } from "../validation";
import { getResource, resourceEnabledFor, type ResourceDef } from "@/lib/resources";
import type { CompanyKind } from "@/lib/companies";
import { assertRefs, delegate, resolveLabels } from "./refs";
import { HOOKS } from "./hooks";
import { can } from "@/lib/rbac";

type Row = Record<string, unknown>;

export function requireResource(ctx: CompanyCtx, key: string): ResourceDef {
  const def = getResource(key);
  if (!def || !resourceEnabledFor(def, ctx.company.kind as CompanyKind)) throw notFound(`Module "${key}" is not available for ${ctx.company.name}`);
  return def;
}

export interface ListOptions {
  q?: string;
  page?: number;
  pageSize?: number;
  filters?: Record<string, string>;
  includeDeleted?: boolean;
  sort?: string;
  dir?: "asc" | "desc";
  /** Keyset pagination: id of the last row already shown. Used by LARGE_DB tenants instead of OFFSET. */
  cursor?: string;
  /** Inclusive createdAt range (ISO dates). */
  createdFrom?: string;
  createdTo?: string;
  /** Skip COUNT(*) — infinite-scroll tables on large tenants only need `nextCursor`. */
  skipCount?: boolean;
}

export const LARGE_PAGE_SIZE = 200;

export async function listRecords(ctx: CompanyCtx, key: string, opts: ListOptions = {}) {
  const def = requireResource(ctx, key);
  assertCan(ctx, def.group, "read");
  const where = buildWhere(ctx, def, opts);
  const large = ctx.company.scaleTier === "LARGE_DB";
  const pageSize = Math.min(Math.max(Number.isFinite(opts.pageSize) ? (opts.pageSize as number) : large ? LARGE_PAGE_SIZE : 50, 1), 500);
  const page = Math.max(Number.isFinite(opts.page) ? (opts.page as number) : 1, 1);
  const sortable = new Set([...def.fields.map((f) => f.name), "createdAt", "updatedAt"]);
  // Keyset pages compare against the cursor row's sort value; SQL comparisons with NULL drop rows, so
  // large tenants (and any cursor request) default to the never-null createdAt instead of e.g. dueAt.
  const keyset = large || !!opts.cursor;
  const fallback = keyset ? { createdAt: "desc" } : (def.orderBy ?? { createdAt: "desc" });
  const primary = opts.sort && sortable.has(opts.sort) ? { [opts.sort]: opts.dir === "asc" ? "asc" : "desc" } : fallback;
  // The id tie-breaker makes the order total, which keyset pagination needs to never skip or repeat a row.
  const orderBy = [primary, { id: "asc" }];
  const d = delegate(db, def.model);
  const paging = opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : { skip: (page - 1) * pageSize };
  const [found, total] = await Promise.all([
    (opts.cursor
      ? // A cursor from another tenant (or a deleted row) simply yields an empty page: `where` still scopes by company.
        d.findFirst({ where: { ...where, id: opts.cursor }, select: { id: true } }).then((c: unknown) => (c ? d.findMany({ where, orderBy, ...paging, take: pageSize + 1 }) : []))
      : d.findMany({ where, orderBy, ...paging, take: pageSize + 1 })) as Promise<Row[]>,
    opts.skipCount ? Promise.resolve(-1) : (d.count({ where }) as Promise<number>),
  ]);
  const hasMore = found.length > pageSize;
  const rows = hasMore ? found.slice(0, pageSize) : found;
  const labels = redactLabels(ctx, await resolveLabels(db, ctx.company.id, def.fields, rows));
  return { rows: serialize(rows), total, page, pageSize, labels, nextCursor: hasMore ? (rows[rows.length - 1].id as string) : null, scaleTier: ctx.company.scaleTier };
}

function buildWhere(ctx: CompanyCtx, def: ResourceDef, opts: ListOptions): Row {
  const where: Row = { companyId: ctx.company.id };
  // Only admins and the founder may look at soft-deleted rows.
  const canSeeDeleted = opts.includeDeleted && (ctx.role === "FOUNDER_ADMIN" || ctx.role === "COMPANY_ADMIN");
  if (!canSeeDeleted) where.deletedAt = null;
  const and: Row[] = [];
  const range: Row = {};
  const from = opts.createdFrom ? new Date(opts.createdFrom) : null;
  const to = opts.createdTo ? new Date(opts.createdTo) : null;
  if (from && !Number.isNaN(from.getTime())) range.gte = from;
  if (to && !Number.isNaN(to.getTime())) range.lte = /^\d{4}-\d{2}-\d{2}$/.test(opts.createdTo!) ? new Date(to.getTime() + 86399999) : to;
  if (Object.keys(range).length) and.push({ createdAt: range });
  if (opts.q && def.searchFields.length) {
    and.push({ OR: def.searchFields.map((f) => ({ [f]: { contains: opts.q, mode: "insensitive" } })) });
  }
  for (const [k, v] of Object.entries(opts.filters ?? {})) {
    const f = def.fields.find((x) => x.name === k);
    if (!f || v === "") continue;
    if (f.type === "select" || f.type === "ref" || f.type === "user" || f.type === "text") and.push({ [k]: v === "null" ? null : v });
    else if (f.type === "boolean") and.push({ [k]: v === "true" });
  }
  if (and.length) where.AND = and;
  return where;
}

export async function getRecord(ctx: CompanyCtx, key: string, id: string) {
  const def = requireResource(ctx, key);
  assertCan(ctx, def.group, "read");
  const row = await delegate(db, def.model).findFirst({ where: { id, companyId: ctx.company.id, deletedAt: null } });
  if (!row) throw notFound();
  const labels = redactLabels(ctx, await resolveLabels(db, ctx.company.id, def.fields, [row]));
  return { row: serialize(row) as Row, labels };
}

/** Contract titles are confidential: without contract read access a linked contract shows as restricted. */
export function redactLabels(ctx: CompanyCtx, labels: Record<string, Record<string, string>>) {
  if (labels.contractId && !can({ role: ctx.role, canViewContracts: ctx.canViewContracts }, "contracts", "read")) {
    labels.contractId = Object.fromEntries(Object.keys(labels.contractId).map((id) => [id, "🔒"]));
  }
  return labels;
}

async function customDefs(tx: Tx, ctx: CompanyCtx, def: ResourceDef) {
  if (!def.customFields) return [];
  return tx.customFieldDef.findMany({ where: { companyId: ctx.company.id, entity: def.key }, orderBy: { order: "asc" } });
}

/** Validate input for a create. Shared by the API and the importer (dry-run). */
export async function prepareCreate(tx: Tx, ctx: CompanyCtx, def: ResourceDef, input: unknown) {
  const schema = buildSchema(def.fields, "create", !!def.customFields);
  const data = schema.parse(input) as Row;
  if (def.customFields) {
    const { values, errors } = validateCustomFields(data.customFields as Row | undefined, await customDefs(tx, ctx, def), "create");
    if (errors.length) throw badRequest(errors.join("; "));
    data.customFields = values;
  }
  // Drop nulls so database defaults apply.
  for (const k of Object.keys(data)) if (data[k] === null || data[k] === undefined) delete data[k];
  await assertRefs(tx, ctx.company.id, def.fields, data);
  await HOOKS[def.key]?.validate?.({ tx, ctx, data, mode: "create" });
  return data;
}

/** Insert a validated record inside an existing transaction (used by API create and importer commit). */
export async function createInTx(tx: Tx, ctx: CompanyCtx, def: ResourceDef, input: unknown) {
  const data = await prepareCreate(tx, ctx, def, input);
  const hooks = HOOKS[def.key];
  await hooks?.beforeWrite?.({ tx, ctx, data, mode: "create" });
  const record = (await delegate(tx, def.model).create({
    data: { ...data, companyId: ctx.company.id, createdById: ctx.actor.id },
  })) as Row;
  await hooks?.afterCreate?.({ tx, ctx, data, record });
  await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "create", entity: def.key, entityId: record.id as string, after: record, ip: ctx.actor.ip });
  return record;
}

export async function createRecord(ctx: CompanyCtx, key: string, input: unknown) {
  const def = requireResource(ctx, key);
  assertCan(ctx, def.group, "create");
  assertNotPaused(ctx);
  const record = await db.$transaction((tx) => createInTx(tx, ctx, def, input));
  return serialize(record);
}

async function loadForWrite(tx: Tx, ctx: CompanyCtx, def: ResourceDef, id: string) {
  const before = (await delegate(tx, def.model).findFirst({ where: { id, companyId: ctx.company.id, deletedAt: null } })) as Row | null;
  if (!before) throw notFound();
  if (def.freezable && before.isFrozen && ctx.role !== "FOUNDER_ADMIN") throw locked(`This ${def.singular.toLowerCase()} is frozen by the Founder`);
  assertOwnership(ctx, before, def.ownerFields);
  return before;
}

export async function updateRecord(ctx: CompanyCtx, key: string, id: string, input: unknown) {
  const def = requireResource(ctx, key);
  assertCan(ctx, def.group, "update");
  assertNotPaused(ctx);
  const schema = buildSchema(def.fields, "update", !!def.customFields);
  const data = schema.parse(input) as Row;
  // Never null-out required / defaulted columns.
  for (const f of def.fields) if (data[f.name] === null && (f.required || f.default !== undefined)) delete data[f.name];
  for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];

  const updated = await db.$transaction(async (tx) => {
    const before = await loadForWrite(tx, ctx, def, id);
    if (def.customFields && data.customFields !== undefined) {
      const merged = { ...((before.customFields as Row) ?? {}), ...(data.customFields as Row) };
      const { values, errors } = validateCustomFields(merged, await customDefs(tx, ctx, def), "update");
      if (errors.length) throw badRequest(errors.join("; "));
      data.customFields = values;
    }
    await assertRefs(tx, ctx.company.id, def.fields, data);
    // An ownership-scoped user may not hand a record to someone else and lose access silently.
    await HOOKS[def.key]?.validate?.({ tx, ctx, data, before, mode: "update" });
    await HOOKS[def.key]?.beforeWrite?.({ tx, ctx, data, before, mode: "update" });
    const after = (await delegate(tx, def.model).update({ where: { id }, data })) as Row;
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "update", entity: def.key, entityId: id, before, after, ip: ctx.actor.ip });
    return after;
  });
  return serialize(updated);
}

/** Soft delete by default; founders may hard delete. */
export async function deleteRecord(ctx: CompanyCtx, key: string, id: string, opts: { hard?: boolean } = {}) {
  const def = requireResource(ctx, key);
  assertCan(ctx, def.group, "delete");
  assertNotPaused(ctx);
  if (opts.hard && ctx.role !== "FOUNDER_ADMIN") throw forbidden("Only the Founder can permanently delete records");
  await db.$transaction(async (tx) => {
    const before = await loadForWrite(tx, ctx, def, id);
    if (opts.hard) await delegate(tx, def.model).delete({ where: { id } });
    else await delegate(tx, def.model).update({ where: { id }, data: { deletedAt: new Date() } });
    await HOOKS[def.key]?.afterDelete?.({ tx, ctx, record: before });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: opts.hard ? "hard_delete" : "delete", entity: def.key, entityId: id, before, after: opts.hard ? null : { ...before, deletedAt: new Date() }, ip: ctx.actor.ip });
  });
  return { ok: true };
}

export async function restoreRecord(ctx: CompanyCtx, key: string, id: string) {
  const def = requireResource(ctx, key);
  if (ctx.role !== "FOUNDER_ADMIN" && ctx.role !== "COMPANY_ADMIN") throw forbidden("Only admins can restore records");
  assertNotPaused(ctx);
  return db.$transaction(async (tx) => {
    const before = (await delegate(tx, def.model).findFirst({ where: { id, companyId: ctx.company.id, NOT: { deletedAt: null } } })) as Row | null;
    if (!before) throw notFound();
    const after = await delegate(tx, def.model).update({ where: { id }, data: { deletedAt: null } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "restore", entity: def.key, entityId: id, before, after, ip: ctx.actor.ip });
    return serialize(after);
  });
}

/** Founder-only: freeze / unfreeze a running workflow record (campaign, event, cohort, brief, deal). */
export async function setFrozen(ctx: CompanyCtx, key: string, id: string, frozen: boolean) {
  const def = requireResource(ctx, key);
  if (ctx.role !== "FOUNDER_ADMIN") throw forbidden("Founder Admin only");
  if (!def.freezable) throw badRequest(`${def.label} cannot be frozen`);
  return db.$transaction(async (tx) => {
    const before = (await delegate(tx, def.model).findFirst({ where: { id, companyId: ctx.company.id } })) as Row | null;
    if (!before) throw notFound();
    const after = await delegate(tx, def.model).update({ where: { id }, data: { isFrozen: frozen, frozenAt: frozen ? new Date() : null } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: frozen ? "freeze" : "unfreeze", entity: def.key, entityId: id, before, after, ip: ctx.actor.ip });
    return serialize(after);
  });
}

/** PR approvals (campaigns and pitches). */
export async function setApproval(ctx: CompanyCtx, key: "pr-campaigns" | "pr-pitches", id: string, status: "APPROVED" | "REJECTED" | "PENDING") {
  const def = requireResource(ctx, key);
  assertCan(ctx, "pr", "approve");
  assertNotPaused(ctx);
  return db.$transaction(async (tx) => {
    const before = await loadForWrite(tx, ctx, def, id);
    const data: Row = { approvalStatus: status };
    if (key === "pr-campaigns") {
      data.approvedById = status === "APPROVED" ? ctx.actor.id : null;
      data.approvedAt = status === "APPROVED" ? new Date() : null;
      if (status !== "APPROVED" && before.status === "ACTIVE") data.status = "PAUSED";
    }
    const after = await delegate(tx, def.model).update({ where: { id }, data });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: `approval:${status.toLowerCase()}`, entity: key, entityId: id, before, after, ip: ctx.actor.ip });
    return serialize(after);
  });
}
