import "server-only";
import * as XLSX from "xlsx";
import { ZodError, z } from "zod";
import { db, type Tx } from "../db";
import { assertCan, assertNotPaused, type CompanyCtx } from "../context";
import { audit } from "../audit";
import { HttpError, badRequest } from "../errors";
import { CONTACT_FIELDS, getResource, IMPORT_TARGETS, type FieldDef, type ResourceDef } from "@/lib/resources";
import type { PermissionGroup } from "@/lib/rbac";
import { createInTx, prepareCreate, requireResource, listRecords } from "./resource";
import { createContactInTx, prepareContact, listContacts } from "./contacts";
import { delegate } from "./refs";

export const MAX_IMPORT_ROWS = 5000;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_EXPORT_ROWS = 100_000;

export interface ParsedSheet {
  sheetNames: string[];
  sheet: string;
  headers: string[];
  rows: Record<string, unknown>[];
}

export type SheetChooser = string | ((sheetNames: string[]) => string | undefined);

/**
 * Parse .xlsx / .xls / .csv into header-keyed rows. Handles UTF-8 (Arabic) CSV with or without BOM.
 * `sheet` is a sheet name, or a function that picks one (used to open a company's own sheet in a
 * workbook that holds one sheet per company).
 */
export function parseWorkbook(buf: Buffer, fileName: string, sheet?: SheetChooser): ParsedSheet {
  if (buf.byteLength > MAX_FILE_BYTES) throw badRequest("File is larger than 10 MB");
  const lower = fileName.toLowerCase();
  let wb: XLSX.WorkBook;
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = buf.toString("utf8").replace(/^\uFEFF/, "");
    wb = XLSX.read(text, { type: "string", cellDates: true, raw: false });
  } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".xlsm")) {
    wb = XLSX.read(buf, { type: "buffer", cellDates: true });
  } else {
    throw badRequest("Unsupported file type. Upload .xlsx, .xls or .csv");
  }
  const wanted = typeof sheet === "function" ? sheet(wb.SheetNames) : sheet;
  if (wanted && !wb.SheetNames.includes(wanted)) throw badRequest(`Sheet "${wanted}" was not found. Sheets: ${wb.SheetNames.join(", ")}`);
  const name = wanted ?? wb.SheetNames[0];
  if (!name) throw badRequest("The workbook has no sheets");
  const ws = wb.Sheets[name];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", blankrows: false, raw: true });
  // First non-empty row is the header row.
  const headerIdx = matrix.findIndex((r) => r.some((c) => String(c ?? "").trim() !== ""));
  if (headerIdx < 0) throw badRequest("The sheet is empty");
  const seen = new Map<string, number>();
  const headers = (matrix[headerIdx] as unknown[]).map((h, i) => {
    let base = String(h ?? "").trim() || `Column ${i + 1}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    if (n) base = `${base} (${n + 1})`;
    return base;
  });
  const rows = matrix
    .slice(headerIdx + 1)
    .filter((r) => r.some((c) => String(c ?? "").trim() !== ""))
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ""])));
  if (rows.length > MAX_IMPORT_ROWS) throw badRequest(`Too many rows (${rows.length}). The limit is ${MAX_IMPORT_ROWS} per import.`);
  return { sheetNames: wb.SheetNames, sheet: name, headers, rows };
}

export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u065F]/g, "") // Arabic diacritics
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "");

// ───────────── Per-company workbooks ─────────────

type CompanyIdent = { id: string; slug: string; kind: string; name: string; nameAr: string; legalName: string | null };

/** Recognise a company from a sheet name or a cell: slug, kind, name, Arabic name or full legal name. */
export function companyMatcher(companies: CompanyIdent[]) {
  const keys = companies.map((c) => ({ c, names: [c.slug, c.kind, c.name, c.nameAr, c.legalName ?? ""].map(norm).filter(Boolean) }));
  return (value: unknown): CompanyIdent | null => {
    const v = norm(String(value ?? ""));
    if (!v) return null;
    const exact = keys.find((k) => k.names.includes(v));
    if (exact) return exact.c;
    // "Plan B leads", "بلان بي - عملاء", "HIS courses": a name that contains exactly one company's name.
    const tokens = String(value).split(/[\s_\-–—|/:,.()]+/).map(norm).filter(Boolean);
    const partial = keys.filter((k) => k.names.some((n) => (n.length >= 4 && v.includes(n)) || tokens.includes(n)));
    return partial.length === 1 ? partial[0].c : null;
  };
}

async function allCompanies(): Promise<CompanyIdent[]> {
  return db.company.findMany({ select: { id: true, slug: true, kind: true, name: true, nameAr: true, legalName: true } });
}

/**
 * Choose the sheet to import into this workspace:
 *  - an explicitly requested sheet must not be named for another company;
 *  - otherwise prefer the sheet named for this company, then the first sheet not named for another one.
 */
export async function chooseCompanySheet(ctx: CompanyCtx, requested?: string): Promise<(names: string[]) => string | undefined> {
  const match = companyMatcher(await allCompanies());
  return (names) => {
    if (requested) {
      const owner = match(requested);
      if (owner && owner.id !== ctx.company.id) throw badRequest(`Sheet "${requested}" belongs to ${owner.name}. Open the ${owner.name} workspace to import it.`);
      return requested;
    }
    const own = names.find((n) => match(n)?.id === ctx.company.id);
    if (own) return own;
    const neutral = names.find((n) => !match(n));
    if (neutral) return neutral;
    throw badRequest(`This workbook has no sheet for ${ctx.company.name}. Sheets: ${names.join(", ")}`);
  };
}

/** Pseudo-target: a column naming the company each row belongs to. Rows for other companies are rejected. */
export const WORKSPACE_TARGET = "@company";
const WORKSPACE_ALIASES = ["workspace", "company workspace", "tenant", "business unit", "group company", "sister company", "مساحة العمل", "الكيان", "الشركة التابعة"];

export interface TargetField {
  key: string; // field name or "cf:<key>"
  label: string;
  required: boolean;
  type: string;
}

export async function targetFields(ctx: CompanyCtx, entity: string): Promise<{ fields: FieldDef[]; targets: TargetField[]; group: PermissionGroup; def?: ResourceDef }> {
  if (!IMPORT_TARGETS.includes(entity)) throw badRequest("This entity cannot be imported");
  let fields: FieldDef[];
  let group: PermissionGroup = "crm";
  let def: ResourceDef | undefined;
  if (entity === "contacts") fields = CONTACT_FIELDS;
  else {
    def = requireResource(ctx, entity);
    fields = def.fields;
    group = def.group;
  }
  const cfs = entity === "contacts" || def?.customFields ? await db.customFieldDef.findMany({ where: { companyId: ctx.company.id, entity }, orderBy: { order: "asc" } }) : [];
  const targets: TargetField[] = [
    ...fields.filter((f) => !f.readOnly).map((f) => ({ key: f.name, label: f.label, required: !!f.required, type: f.type })),
    ...cfs.map((c) => ({ key: `cf:${c.key}`, label: `${c.label} (custom)`, required: c.required, type: c.type.toLowerCase() })),
    { key: WORKSPACE_TARGET, label: "Workspace / company (row check)", required: false, type: "company" },
  ];
  return { fields, targets, group, def };
}

/** Suggest header -> field mapping using names, labels and bilingual aliases. */
export function autoDetect(headers: string[], fields: FieldDef[], targets: TargetField[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const used = new Set<string>();
  const candidates = targets.map((t) => {
    const f = fields.find((x) => x.name === t.key);
    const names = t.key === WORKSPACE_TARGET ? WORKSPACE_ALIASES : [t.key.replace(/^cf:/, ""), t.label.replace(/ \(custom\)$/, ""), ...(f?.aliases ?? [])];
    // "contactId" should also match "contact"
    if (t.key.endsWith("Id")) names.push(t.key.slice(0, -2));
    return { key: t.key, names: names.map(norm) };
  });
  // exact matches first, then prefix/contains matches
  for (const pass of ["exact", "fuzzy"] as const) {
    for (const h of headers) {
      if (mapping[h]) continue;
      const nh = norm(h);
      if (!nh) continue;
      const hit = candidates.find((c) => !used.has(c.key) && c.names.some((n) => (pass === "exact" ? n === nh : n.length > 3 && (nh.includes(n) || n.includes(nh)))));
      if (hit) {
        mapping[h] = hit.key;
        used.add(hit.key);
      }
    }
  }
  return mapping;
}

export const mappingSchema = z.record(z.string(), z.string());

export function applyMapping(row: Record<string, unknown>, mapping: Record<string, string>) {
  const out: Record<string, unknown> = {};
  const cf: Record<string, unknown> = {};
  for (const [header, target] of Object.entries(mapping)) {
    if (!target || target === WORKSPACE_TARGET) continue;
    const v = row[header];
    if (target.startsWith("cf:")) cf[target.slice(3)] = v;
    else out[target] = v;
  }
  if (Object.keys(cf).length) out.customFields = cf;
  return out;
}

/**
 * Spreadsheets carry human values for references ("Vodafone Egypt", "sara@planb.com").
 * Translate them into ids of records that belong to this company.
 */
async function resolveRefs(tx: Tx, ctx: CompanyCtx, fields: FieldDef[], data: Record<string, unknown>, cache: Map<string, string | null>) {
  for (const f of fields) {
    if (f.type !== "ref" && f.type !== "user") continue;
    const raw = data[f.name];
    if (raw === undefined || raw === null || String(raw).trim() === "") continue;
    const v = String(raw).trim();
    const ck = `${f.name}|${v.toLowerCase()}`;
    if (!cache.has(ck)) {
      let id: string | null = null;
      if (f.type === "user") {
        const u = await tx.user.findFirst({
          where: { deletedAt: null, OR: [{ id: v }, { email: { equals: v, mode: "insensitive" } }, { name: { equals: v, mode: "insensitive" } }], AND: [{ OR: [{ systemRole: "FOUNDER_ADMIN" }, { memberships: { some: { companyId: ctx.company.id } } }] }] },
          select: { id: true },
        });
        id = u?.id ?? null;
      } else if (f.ref === "contacts") {
        const [first, ...rest] = v.split(/\s+/);
        const l = await tx.companyContact.findFirst({
          where: {
            companyId: ctx.company.id,
            deletedAt: null,
            contact: { OR: [{ id: v }, { email: { equals: v, mode: "insensitive" } }, { phone: v }, { AND: [{ firstName: { equals: first, mode: "insensitive" } }, ...(rest.length ? [{ lastName: { equals: rest.join(" "), mode: "insensitive" as const } }] : [])] }] },
          },
          select: { contactId: true },
        });
        id = l?.contactId ?? null;
      } else if (f.ref === "pipelines") {
        id = (await tx.pipeline.findFirst({ where: { companyId: ctx.company.id, deletedAt: null, OR: [{ id: v }, { name: { equals: v, mode: "insensitive" } }] }, select: { id: true } }))?.id ?? null;
      } else if (f.ref === "stages") {
        id = (await tx.pipelineStage.findFirst({ where: { pipeline: { companyId: ctx.company.id, deletedAt: null }, OR: [{ id: v }, { name: { equals: v, mode: "insensitive" } }] }, select: { id: true } }))?.id ?? null;
      } else if (f.ref) {
        const def = getResource(f.ref)!;
        const r = await delegate(tx, def.model).findFirst({
          where: { companyId: ctx.company.id, deletedAt: null, OR: [{ id: v }, ...(def.titleField !== "id" ? [{ [def.titleField]: { equals: v, mode: "insensitive" } }] : []), ...(f.ref === "affiliates" ? [{ code: { equals: v, mode: "insensitive" } }] : [])] },
          select: { id: true },
        });
        id = r?.id ?? null;
      }
      cache.set(ck, id);
    }
    const id = cache.get(ck);
    if (!id) throw badRequest(`${f.label}: "${v}" was not found in ${ctx.company.name}`);
    data[f.name] = id;
  }
}

export interface RowError {
  row: number; // 1-based spreadsheet row number (header = row 1)
  errors: string[];
}

function describe(err: unknown): string[] {
  if (err instanceof ZodError) {
    const flat = err.flatten();
    return [...flat.formErrors, ...Object.entries(flat.fieldErrors).map(([k, v]) => `${k}: ${(v ?? []).join(", ")}`)];
  }
  if (err instanceof HttpError) return [err.message];
  if (err instanceof Error) return [err.message.split("\n").pop() ?? err.message];
  return [String(err)];
}

function assertImportPerms(ctx: CompanyCtx, group: PermissionGroup) {
  if (group === "contracts") {
    if (ctx.role !== "FOUNDER_ADMIN") throw new HttpError(403, "Only the Founder can import contracts");
  } else assertCan(ctx, group, "import");
}

export async function previewImport(ctx: CompanyCtx, entity: string, file: { buf: Buffer; name: string }, sheet?: string) {
  const { fields, targets, group } = await targetFields(ctx, entity);
  assertImportPerms(ctx, group);
  const parsed = parseWorkbook(file.buf, file.name, await chooseCompanySheet(ctx, sheet));
  return {
    sheetNames: parsed.sheetNames,
    sheet: parsed.sheet,
    headers: parsed.headers,
    sample: parsed.rows.slice(0, 10),
    totalRows: parsed.rows.length,
    targets,
    mapping: autoDetect(parsed.headers, fields, targets),
  };
}

/** Validate every row without writing. */
export async function validateImport(ctx: CompanyCtx, entity: string, file: { buf: Buffer; name: string }, mapping: Record<string, string>, sheet?: string) {
  const { fields, targets, group, def } = await targetFields(ctx, entity);
  assertImportPerms(ctx, group);
  const parsed = parseWorkbook(file.buf, file.name, await chooseCompanySheet(ctx, sheet));
  const workspaceCol = Object.entries(mapping).find(([, t]) => t === WORKSPACE_TARGET)?.[0];
  const matchCompany = workspaceCol ? companyMatcher(await allCompanies()) : null;
  const missing = targets.filter((t) => t.required && !Object.values(mapping).includes(t.key) && !fields.find((f) => f.name === t.key)?.default);
  if (missing.length) throw badRequest(`Map the required field(s): ${missing.map((m) => m.label).join(", ")}`);
  const errors: RowError[] = [];
  const valid: { row: number; input: Record<string, unknown> }[] = [];
  const cache = new Map<string, string | null>();
  for (const [i, raw] of parsed.rows.entries()) {
    const rowNo = i + 2;
    try {
      if (workspaceCol && matchCompany) {
        const cell = String(raw[workspaceCol] ?? "").trim();
        if (cell) {
          const owner = matchCompany(cell);
          if (!owner) throw badRequest(`Unknown company "${cell}" in column "${workspaceCol}"`);
          if (owner.id !== ctx.company.id) throw badRequest(`Row belongs to ${owner.name}; import it from the ${owner.name} workspace`);
        }
      }
      const input = applyMapping(raw, mapping);
      await resolveRefs(db, ctx, fields, input, cache);
      if (entity === "contacts") await prepareContact(db, ctx, input);
      else await prepareCreate(db, ctx, def!, input);
      valid.push({ row: rowNo, input });
    } catch (e) {
      errors.push({ row: rowNo, errors: describe(e) });
    }
  }
  return { parsed, valid, errors, def };
}

export async function commitImport(
  ctx: CompanyCtx,
  entity: string,
  file: { buf: Buffer; name: string },
  mapping: Record<string, string>,
  opts: { sheet?: string; mode: "valid_only" | "all_or_nothing" },
) {
  assertNotPaused(ctx);
  const { parsed, valid, errors, def } = await validateImport(ctx, entity, file, mapping, opts.sheet);
  if (opts.mode === "all_or_nothing" && errors.length) {
    await db.importJob.create({
      data: { companyId: ctx.company.id, userId: ctx.actor.id, entity, fileName: file.name, totalRows: parsed.rows.length, successRows: 0, errorRows: errors.length, errors: errors.slice(0, 500) as never, status: "FAILED" },
    });
    return { committed: 0, errors, totalRows: parsed.rows.length };
  }
  let merged = 0;
  const job = await db.$transaction(
    async (tx) => {
      for (const v of valid) {
        try {
          if (entity === "contacts") {
            const r = await createContactInTx(tx, ctx, v.input);
            if (r.merged) merged++;
          } else await createInTx(tx, ctx, def!, v.input);
        } catch (e) {
          // Any failure inside the transaction rolls back the whole import.
          throw badRequest(`Row ${v.row}: ${describe(e).join("; ")} — nothing was imported`);
        }
      }
      const job = await tx.importJob.create({
        data: { companyId: ctx.company.id, userId: ctx.actor.id, entity, fileName: file.name, totalRows: parsed.rows.length, successRows: valid.length, errorRows: errors.length, errors: errors.slice(0, 500) as never, status: "COMMITTED" },
      });
      await audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "import", entity, entityId: job.id, after: { fileName: file.name, rows: valid.length, skipped: errors.length, mapping }, ip: ctx.actor.ip });
      return job;
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
  return { committed: valid.length, merged, errors, totalRows: parsed.rows.length, jobId: job.id };
}

export async function importHistory(ctx: CompanyCtx) {
  return db.importJob.findMany({ where: { companyId: ctx.company.id }, orderBy: { createdAt: "desc" }, take: 20 });
}

// ───────────── Export ─────────────

export async function exportRows(ctx: CompanyCtx, entity: string, format: "csv" | "xlsx") {
  let fields: FieldDef[];
  let rows: Record<string, unknown>[] = [];
  let labels: Record<string, Record<string, string>> = {};
  const all: Record<string, unknown>[] = [];
  if (entity === "contacts") {
    assertCan(ctx, "crm", "export");
    fields = CONTACT_FIELDS;
    let cursor: string | undefined;
    do {
      const r = await listContacts(ctx, { pageSize: 500, cursor, skipCount: true });
      all.push(...(r.rows as Record<string, unknown>[]));
      labels = { ...labels, ownerId: { ...(labels.ownerId ?? {}), ...r.labels.ownerId } };
      cursor = r.nextCursor ?? undefined;
    } while (cursor && all.length < MAX_EXPORT_ROWS);
  } else {
    const def = requireResource(ctx, entity);
    if (def.group === "contracts") {
      if (ctx.role !== "FOUNDER_ADMIN") throw new HttpError(403, "Only the Founder can export contracts");
    } else assertCan(ctx, def.group, "export");
    fields = def.fields;
    // Keyset pages: constant cost per page even deep into large tenants' tables (Plan B).
    let cursor: string | undefined;
    do {
      const r = await listRecords(ctx, entity, { pageSize: 500, cursor, skipCount: true });
      all.push(...(r.rows as Record<string, unknown>[]));
      for (const [k, v] of Object.entries(r.labels)) labels[k] = { ...(labels[k] ?? {}), ...v };
      cursor = r.nextCursor ?? undefined;
    } while (cursor && all.length < MAX_EXPORT_ROWS);
  }
  rows = all;
  const cfs = await db.customFieldDef.findMany({ where: { companyId: ctx.company.id, entity }, orderBy: { order: "asc" } });
  const header = ["id", ...fields.map((f) => f.label), ...cfs.map((c) => c.label), "Created at"];
  const data = rows.map((r) => [
    r.id,
    ...fields.map((f) => {
      const v = r[f.name];
      if ((f.type === "ref" || f.type === "user") && typeof v === "string") return labels[f.name]?.[v] ?? v;
      if (Array.isArray(v)) return v.join(", ");
      if (v === null || v === undefined) return "";
      return v as string | number | boolean;
    }),
    ...cfs.map((c) => ((r.customFields as Record<string, unknown>) ?? {})[c.key] ?? ""),
    r.createdAt,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([header, ...data]);
  await db.$transaction((tx) => audit(tx, { actorId: ctx.actor.id, companyId: ctx.company.id, action: "export", entity, after: { rows: rows.length, format }, ip: ctx.actor.ip }));
  if (format === "csv") {
    return { body: Buffer.from("\uFEFF" + XLSX.utils.sheet_to_csv(ws), "utf8"), contentType: "text/csv; charset=utf-8", ext: "csv" };
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, entity.slice(0, 31));
  return { body: XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: "xlsx" };
}
