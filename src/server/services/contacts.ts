import "server-only";
import { z } from "zod";
import type { ContactRelationship } from "@prisma/client";
import { db, type Tx } from "../db";
import { assertCan, assertNotPaused, assertOwnership, type Actor, type CompanyCtx } from "../context";
import { audit, serialize } from "../audit";
import { badRequest, forbidden, notFound } from "../errors";
import { buildSchema, validateCustomFields } from "../validation";
import { CONTACT_FIELDS } from "@/lib/resources";
import { assertRefInCompany } from "./refs";

const CONTACT_COLUMNS = ["firstName", "lastName", "fullNameAr", "email", "phone", "organization", "jobTitle", "city", "country", "tags"] as const;
const LINK_COLUMNS = ["relationship", "ownerId"] as const;

function split(data: Record<string, unknown>) {
  const contact: Record<string, unknown> = {};
  const link: Record<string, unknown> = {};
  for (const k of CONTACT_COLUMNS) if (data[k] !== undefined) contact[k] = data[k];
  for (const k of LINK_COLUMNS) if (data[k] !== undefined) link[k] = data[k];
  if (data.customFields !== undefined) link.customFields = data.customFields;
  return { contact, link };
}

function flatten(link: { id: string; relationship: ContactRelationship; ownerId: string | null; customFields: unknown; contact: Record<string, unknown> }) {
  return { ...link.contact, linkId: link.id, relationship: link.relationship, ownerId: link.ownerId, customFields: link.customFields };
}

export async function listContacts(
  ctx: CompanyCtx,
  opts: { q?: string; page?: number; pageSize?: number; relationship?: string; cursor?: string; createdFrom?: string; createdTo?: string; skipCount?: boolean } = {},
) {
  assertCan(ctx, "crm", "read");
  const large = ctx.company.scaleTier === "LARGE_DB";
  const pageSize = Math.min(Math.max(Number.isFinite(opts.pageSize) ? (opts.pageSize as number) : large ? 200 : 50, 1), 500);
  const page = Math.max(Number.isFinite(opts.page) ? (opts.page as number) : 1, 1);
  const created: { gte?: Date; lte?: Date } = {};
  const from = opts.createdFrom ? new Date(opts.createdFrom) : null;
  const to = opts.createdTo ? new Date(opts.createdTo) : null;
  if (from && !Number.isNaN(from.getTime())) created.gte = from;
  if (to && !Number.isNaN(to.getTime())) created.lte = /^\d{4}-\d{2}-\d{2}$/.test(opts.createdTo!) ? new Date(to.getTime() + 86399999) : to;
  const q = opts.q?.trim();
  const where = {
    companyId: ctx.company.id,
    deletedAt: null,
    contact: {
      deletedAt: null,
      ...(q
        ? {
            OR: ["firstName", "lastName", "fullNameAr", "email", "phone", "organization"].map((f) => ({ [f]: { contains: q, mode: "insensitive" as const } })),
          }
        : {}),
    },
    ...(opts.relationship ? { relationship: opts.relationship as ContactRelationship } : {}),
    ...(Object.keys(created).length ? { createdAt: created } : {}),
  };
  // Keyset pagination over the company link rows (cursor = link id, scoped by `where`).
  const cursorOk = opts.cursor ? !!(await db.companyContact.findFirst({ where: { ...where, id: opts.cursor }, select: { id: true } })) : true;
  const [found, total] = await Promise.all([
    cursorOk
      ? db.companyContact.findMany({
          where,
          include: { contact: true },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : { skip: (page - 1) * pageSize }),
          take: pageSize + 1,
        })
      : Promise.resolve([]),
    opts.skipCount ? Promise.resolve(-1) : db.companyContact.count({ where }),
  ]);
  const hasMore = found.length > pageSize;
  const links = hasMore ? found.slice(0, pageSize) : found;
  const ownerIds = [...new Set(links.map((l) => l.ownerId).filter(Boolean))] as string[];
  const owners = await db.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true } });
  return {
    rows: serialize(links.map((l) => flatten(l as never))),
    total,
    page,
    pageSize,
    labels: { ownerId: Object.fromEntries(owners.map((o) => [o.id, o.name])) },
    nextCursor: hasMore ? links[links.length - 1].id : null,
  };
}

/** Find an existing global contact to merge into (email first, then phone). */
export async function findDuplicate(tx: Tx, email?: unknown, phone?: unknown) {
  if (typeof email === "string" && email) {
    const c = await tx.contact.findFirst({ where: { email: { equals: email, mode: "insensitive" }, deletedAt: null } });
    if (c) return c;
  }
  if (typeof phone === "string" && phone.replace(/\D/g, "").length >= 7) {
    const c = await tx.contact.findFirst({ where: { phone, deletedAt: null } });
    if (c) return c;
  }
  return null;
}

export async function prepareContact(tx: Tx, ctx: CompanyCtx, input: unknown) {
  const data = buildSchema(CONTACT_FIELDS, "create", true).parse(input) as Record<string, unknown>;
  const defs = await tx.customFieldDef.findMany({ where: { companyId: ctx.company.id, entity: "contacts" } });
  const cf = validateCustomFields(data.customFields as Record<string, unknown> | undefined, defs, "create");
  if (cf.errors.length) throw badRequest(cf.errors.join("; "));
  data.customFields = cf.values;
  for (const k of Object.keys(data)) if (data[k] === null || data[k] === undefined) delete data[k];
  if (data.ownerId) await assertRefInCompany(tx, ctx.company.id, { name: "ownerId", label: "Owner", type: "user" }, data.ownerId as string);
  return data;
}

/**
 * Create (or link) a contact into the current company. If the person already exists globally
 * (same email / phone) the existing contact is linked instead of duplicated — this is what builds
 * the cross-company graph.
 */
export async function createContactInTx(tx: Tx, ctx: CompanyCtx, input: unknown) {
  const data = await prepareContact(tx, ctx, input);
  const { contact, link } = split(data);
  let existing = await findDuplicate(tx, contact.email, contact.phone);
  if (!existing) {
    existing = await tx.contact.create({ data: { ...(contact as { firstName: string }), createdById: ctx.actor.id } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "create", entity: "contacts", entityId: existing.id, after: existing, ip: ctx.actor.ip });
  }
  const prior = await tx.companyContact.findUnique({ where: { companyId_contactId: { companyId: ctx.company.id, contactId: existing.id } } });
  const linkRow = prior
    ? await tx.companyContact.update({ where: { id: prior.id }, data: { ...link, deletedAt: null } })
    : await tx.companyContact.create({
        data: { companyId: ctx.company.id, contactId: existing.id, ownerId: (link.ownerId as string) ?? ctx.actor.id, relationship: (link.relationship as ContactRelationship) ?? "LEAD", customFields: (link.customFields as object) ?? {} },
      });
  await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: prior ? "relink" : "link", entity: "company_contacts", entityId: linkRow.id, before: prior, after: linkRow, ip: ctx.actor.ip });
  return { contact: existing, link: linkRow, merged: !!prior || existing.createdById !== ctx.actor.id };
}

export async function createContact(ctx: CompanyCtx, input: unknown) {
  assertCan(ctx, "crm", "create");
  assertNotPaused(ctx);
  const res = await db.$transaction((tx) => createContactInTx(tx, ctx, input));
  return serialize({ ...res.contact, linkId: res.link.id, relationship: res.link.relationship, ownerId: res.link.ownerId, customFields: res.link.customFields });
}

async function loadLink(tx: Tx, ctx: CompanyCtx, contactId: string) {
  const link = await tx.companyContact.findFirst({ where: { companyId: ctx.company.id, contactId, deletedAt: null }, include: { contact: true } });
  if (!link || link.contact.deletedAt) throw notFound("Contact not found in this company");
  return link;
}

export async function updateContact(ctx: CompanyCtx, contactId: string, input: unknown) {
  assertCan(ctx, "crm", "update");
  assertNotPaused(ctx);
  const data = buildSchema(CONTACT_FIELDS, "update", true).parse(input) as Record<string, unknown>;
  for (const f of CONTACT_FIELDS) if (data[f.name] === null && (f.required || f.default !== undefined)) delete data[f.name];
  for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
  return db.$transaction(async (tx) => {
    const link = await loadLink(tx, ctx, contactId);
    assertOwnership(ctx, { ownerId: link.ownerId, createdById: link.contact.createdById }, ["ownerId", "createdById"]);
    const { contact, link: linkData } = split(data);
    if (linkData.ownerId) await assertRefInCompany(tx, ctx.company.id, { name: "ownerId", label: "Owner", type: "user" }, linkData.ownerId as string);
    if (linkData.customFields) {
      const defs = await tx.customFieldDef.findMany({ where: { companyId: ctx.company.id, entity: "contacts" } });
      const cf = validateCustomFields({ ...(link.customFields as object), ...(linkData.customFields as object) }, defs, "update");
      if (cf.errors.length) throw badRequest(cf.errors.join("; "));
      linkData.customFields = cf.values;
    }
    const before = flatten(link as never);
    const c = Object.keys(contact).length ? await tx.contact.update({ where: { id: contactId }, data: contact }) : link.contact;
    const l = Object.keys(linkData).length ? await tx.companyContact.update({ where: { id: link.id }, data: linkData }) : link;
    const after = { ...c, linkId: l.id, relationship: l.relationship, ownerId: l.ownerId, customFields: l.customFields };
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "update", entity: "contacts", entityId: contactId, before, after, ip: ctx.actor.ip });
    return serialize(after);
  });
}

/**
 * Soft-delete removes the contact from *this company only* (unlinks). The global contact is only
 * soft-deleted when the founder asks for it explicitly with `global: true`.
 */
export async function deleteContact(ctx: CompanyCtx, contactId: string, opts: { global?: boolean } = {}) {
  assertCan(ctx, "crm", "delete");
  assertNotPaused(ctx);
  if (opts.global && ctx.role !== "FOUNDER_ADMIN") throw forbidden("Only the Founder can delete a contact across all companies");
  await db.$transaction(async (tx) => {
    const link = await loadLink(tx, ctx, contactId);
    const now = new Date();
    await tx.companyContact.update({ where: { id: link.id }, data: { deletedAt: now } });
    if (opts.global) await tx.contact.update({ where: { id: contactId }, data: { deletedAt: now } });
    await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: opts.global ? "delete_global" : "unlink", entity: "contacts", entityId: contactId, before: flatten(link as never), after: null, ip: ctx.actor.ip });
  });
  return { ok: true };
}

/**
 * Cross-company graph for one contact. The caller must see the contact in the current company.
 * History from other companies is visible as a read-only timeline; amounts are only shown for
 * companies the actor is a member of (or to the founder).
 */
export async function contactGraph(ctx: CompanyCtx, contactId: string) {
  assertCan(ctx, "crm", "read");
  const link = await loadLink(db, ctx, contactId);
  const memberOf = new Set(ctx.actor.isFounder ? (await db.company.findMany({ select: { id: true } })).map((c) => c.id) : ctx.actor.memberships.filter((m) => !m.isSuspended).map((m) => m.companyId));
  const [links, activities, deals, leads] = await Promise.all([
    db.companyContact.findMany({ where: { contactId, deletedAt: null }, include: { company: { select: { id: true, name: true, slug: true, color: true } } } }),
    db.activity.findMany({ where: { contactId, deletedAt: null }, orderBy: { createdAt: "desc" }, take: 100, include: { company: { select: { name: true, slug: true, color: true } } } }),
    db.deal.findMany({ where: { contactId, deletedAt: null }, include: { stage: { select: { name: true } }, company: { select: { name: true, slug: true, color: true } } } }),
    db.lead.findMany({ where: { contactId, deletedAt: null }, include: { company: { select: { name: true, slug: true, color: true } } } }),
  ]);
  const editable = (companyId: string) => companyId === ctx.company.id;
  return serialize({
    contact: { ...link.contact, relationship: link.relationship, ownerId: link.ownerId, customFields: link.customFields },
    companies: links.map((l) => ({ ...l.company, relationship: l.relationship, since: l.createdAt, member: memberOf.has(l.companyId) })),
    timeline: activities.map((a) => ({
      id: a.id,
      kind: "activity",
      type: a.type,
      subject: a.subject,
      status: a.status,
      at: a.createdAt,
      company: a.company,
      editable: editable(a.companyId),
      body: memberOf.has(a.companyId) ? a.body : null,
    })),
    deals: deals.map((d) => ({
      id: d.id,
      title: d.title,
      stage: d.stage.name,
      status: d.status,
      value: memberOf.has(d.companyId) ? d.value : null,
      currency: d.currency,
      company: d.company,
      editable: editable(d.companyId),
    })),
    leads: leads.map((l) => ({ id: l.id, title: l.title, status: l.status, company: l.company, editable: editable(l.companyId) })),
  });
}

export const contactSearchSchema = z.object({ q: z.string().max(100).optional() });

/** Global contact lookup used by the "link existing contact" picker. */
export async function searchGlobalContacts(actor: Actor, q: string) {
  if (!q || q.length < 2) return [];
  const rows = await db.contact.findMany({
    where: {
      deletedAt: null,
      OR: [{ firstName: { contains: q, mode: "insensitive" } }, { lastName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { fullNameAr: { contains: q } }],
      // non-founders only find contacts that already exist in one of their companies
      ...(actor.isFounder ? {} : { links: { some: { deletedAt: null, companyId: { in: actor.memberships.filter((m) => !m.isSuspended).map((m) => m.companyId) } } } }),
    },
    take: 20,
    select: { id: true, firstName: true, lastName: true, email: true, organization: true },
  });
  return rows;
}
