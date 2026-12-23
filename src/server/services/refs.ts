import "server-only";
import type { Tx } from "../db";
import { badRequest } from "../errors";
import { getResource, type FieldDef } from "@/lib/resources";

/** Prisma delegate for a model name (generic layer). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function delegate(tx: Tx, model: string): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = (tx as any)[model];
  if (!d) throw new Error(`Unknown model ${model}`);
  return d;
}

/**
 * Tenant isolation for foreign keys: every referenced id must belong to the same company.
 * Contacts are global, so they must be linked to the company through company_contacts.
 * Users must be members of the company (or the founder).
 */
export async function assertRefInCompany(tx: Tx, companyId: string, field: FieldDef, id: string) {
  let ok = false;
  if (field.type === "user") {
    const u = await tx.user.findFirst({
      where: {
        id,
        deletedAt: null,
        OR: [{ systemRole: "FOUNDER_ADMIN" }, { memberships: { some: { companyId } } }],
      },
      select: { id: true },
    });
    ok = !!u;
  } else if (field.ref === "contacts") {
    ok = !!(await tx.companyContact.findFirst({ where: { companyId, contactId: id, deletedAt: null }, select: { id: true } }));
  } else if (field.ref === "pipelines") {
    ok = !!(await tx.pipeline.findFirst({ where: { id, companyId, deletedAt: null }, select: { id: true } }));
  } else if (field.ref === "stages") {
    ok = !!(await tx.pipelineStage.findFirst({ where: { id, pipeline: { companyId } }, select: { id: true } }));
  } else if (field.ref) {
    const def = getResource(field.ref);
    if (!def) throw new Error(`Unknown ref ${field.ref}`);
    ok = !!(await delegate(tx, def.model).findFirst({ where: { id, companyId, deletedAt: null }, select: { id: true } }));
  }
  if (!ok) throw badRequest(`${field.label}: referenced record not found in this company`, { field: field.name });
}

export async function assertRefs(tx: Tx, companyId: string, fields: FieldDef[], data: Record<string, unknown>) {
  for (const f of fields) {
    if ((f.type === "ref" || f.type === "user") && typeof data[f.name] === "string" && data[f.name]) {
      await assertRefInCompany(tx, companyId, f, data[f.name] as string);
    }
  }
}

/**
 * Resolve display labels for reference columns in a page of rows:
 * returns { [field]: { [id]: label } }.
 */
export async function resolveLabels(tx: Tx, companyId: string, fields: FieldDef[], rows: Record<string, unknown>[]) {
  const labels: Record<string, Record<string, string>> = {};
  for (const f of fields) {
    if (f.type !== "ref" && f.type !== "user") continue;
    const ids = [...new Set(rows.map((r) => r[f.name]).filter((v): v is string => typeof v === "string" && !!v))];
    if (!ids.length) continue;
    const map: Record<string, string> = {};
    if (f.type === "user") {
      for (const u of await tx.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })) map[u.id] = u.name;
    } else if (f.ref === "contacts") {
      for (const c of await tx.contact.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }))
        map[c.id] = [c.firstName, c.lastName].filter(Boolean).join(" ");
    } else if (f.ref === "pipelines") {
      for (const p of await tx.pipeline.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, name: true } })) map[p.id] = p.name;
    } else if (f.ref === "stages") {
      for (const s of await tx.pipelineStage.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })) map[s.id] = s.name;
    } else if (f.ref) {
      const def = getResource(f.ref)!;
      const rowsFound = await delegate(tx, def.model).findMany({ where: { id: { in: ids }, companyId } });
      for (const r of rowsFound as Record<string, unknown>[]) map[r.id as string] = String(r[def.titleField] ?? r.id);
    }
    labels[f.name] = map;
  }
  return labels;
}
