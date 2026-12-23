import "server-only";
import * as XLSX from "xlsx";
import { ZodError, z } from "zod";
import type { Company, Prisma } from "@prisma/client";
import { db, type Tx } from "../db";
import { assertFounder, type Actor } from "../context";
import { audit, serialize } from "../audit";
import { HttpError, badRequest, notFound } from "../errors";
import { parseDateLike } from "../validation";
import {
  LIFECYCLE_STATUSES,
  SCALE_TIERS,
  TARGET_SEGMENTS,
  normalizeLifecycle,
  normalizeScaleTier,
  normalizeSegment,
  parseFoundedYear,
} from "@/lib/companies";
import type { FieldDef } from "@/lib/resources";
import { applyMapping, autoDetect, companyMatcher, parseWorkbook, type RowError, type TargetField } from "./import-export";

/**
 * Company metadata (founded year, target segment, lifecycle, scale tier, scope) is owned by the
 * Founder. It can be edited in the Control Tower or bulk-loaded from an Excel / CSV sheet with one
 * row per company. Blank cells keep the current value, so a partial sheet never wipes data.
 */
export const PROFILE_FIELDS: FieldDef[] = [
  { name: "company", label: "Company", type: "text", required: true, aliases: ["slug", "company name", "workspace", "الشركة", "اسم الشركة"] },
  { name: "name", label: "Display name", type: "text", aliases: ["display name", "short name", "brand", "الاسم المختصر"] },
  { name: "nameAr", label: "Arabic name", type: "text", aliases: ["name ar", "arabic", "الاسم بالعربي", "الاسم العربي"] },
  { name: "legalName", label: "Full name", type: "text", aliases: ["full name", "legal name", "registered name", "الاسم الكامل", "الاسم القانوني"] },
  { name: "foundedYear", label: "Founded year", type: "int", aliases: ["founded_year", "founded", "year founded", "established", "est", "since", "سنة التأسيس", "تاريخ التأسيس", "التأسيس"] },
  { name: "targetSegment", label: "Target segment", type: "select", options: TARGET_SEGMENTS, aliases: ["target_segment", "segment", "market", "customers", "الشريحة", "الشريحة المستهدفة", "الفئة المستهدفة"] },
  { name: "lifecycleStatus", label: "Status", type: "select", options: LIFECYCLE_STATUSES, aliases: ["lifecycle", "lifecycle status", "launch status", "stage", "الحالة", "حالة الإطلاق"] },
  { name: "scaleTier", label: "Scale tier", type: "select", options: SCALE_TIERS, aliases: ["scale_tier", "scale", "data tier", "database size", "حجم البيانات"] },
  { name: "launchDate", label: "Launch date", type: "date", aliases: ["launch", "go live", "go-live", "opening date", "تاريخ الإطلاق"] },
  { name: "tagline", label: "Tagline", type: "text", aliases: ["slogan", "الشعار"] },
  { name: "scope", label: "Scope", type: "textarea", aliases: ["focus", "description", "activity", "النشاط"] },
  { name: "scopeAr", label: "Scope (AR)", type: "textarea", aliases: ["scope ar", "arabic scope", "النطاق", "نطاق العمل", "الوصف بالعربي"] },
];

const blank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/** Blank → undefined (keep current value); anything else must normalise or the row is rejected. */
function normalized<T>(fn: (v: unknown) => T | null, message: string) {
  return z.unknown().transform((v, c) => {
    if (blank(v)) return undefined;
    const out = fn(v);
    if (out === null || (typeof out === "number" && Number.isNaN(out))) {
      c.addIssue({ code: z.ZodIssueCode.custom, message: `${message} (got "${String(v)}")` });
      return z.NEVER;
    }
    return out as T;
  });
}

const text = (max: number) =>
  z.unknown().transform((v, c) => {
    if (blank(v)) return undefined;
    const s = String(v).trim();
    if (s.length > max) {
      c.addIssue({ code: z.ZodIssueCode.custom, message: `must be at most ${max} characters` });
      return z.NEVER;
    }
    return s;
  });

export const profileSchema = z.object({
  name: text(80),
  nameAr: text(120),
  legalName: text(160),
  tagline: text(160),
  scope: text(2000),
  scopeAr: text(2000),
  foundedYear: normalized((v) => parseFoundedYear(v), `Founded year must be a year between 1800 and ${new Date().getUTCFullYear()}`),
  targetSegment: normalized(normalizeSegment, "Target segment must be B2B, B2C or B2B_AND_B2C"),
  lifecycleStatus: normalized(normalizeLifecycle, "Status must be ACTIVE or PRE_LAUNCH (pre-launch / upcoming)"),
  scaleTier: normalized(normalizeScaleTier, "Scale tier must be STANDARD or LARGE_DB"),
  launchDate: normalized((v) => {
    const d = parseDateLike(v);
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }, "Launch date is not a valid date"),
});

export type ProfileInput = z.infer<typeof profileSchema>;

/** Drop "keep" (undefined) keys and anything that would not change. */
function changes(before: Company, input: ProfileInput) {
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    const cur = (before as Record<string, unknown>)[k];
    const same = v instanceof Date ? cur instanceof Date && cur.getTime() === v.getTime() : cur === v;
    if (!same) data[k] = v;
  }
  return data;
}

async function applyProfile(tx: Tx, actor: Actor, before: Company, input: ProfileInput, action: string) {
  const data = changes(before, input);
  if (!Object.keys(data).length) return { company: before, changed: false };
  const after = await tx.company.update({ where: { id: before.id }, data: data as Prisma.CompanyUpdateInput });
  await audit(tx, { actorId: actor.id, companyId: before.id, action, entity: "companies", entityId: before.id, before, after, ip: actor.ip });
  return { company: after, changed: true };
}

export async function listCompanyProfiles(actor: Actor) {
  assertFounder(actor);
  return serialize(await db.company.findMany({ orderBy: { createdAt: "asc" } }));
}

export async function updateCompanyProfile(actor: Actor, companyId: string, input: unknown) {
  assertFounder(actor);
  const result = profileSchema.safeParse(input ?? {});
  if (!result.success) throw badRequest(describe(result.error).join("; "));
  const parsed = result.data;
  return db.$transaction(async (tx) => {
    const before = await tx.company.findUnique({ where: { id: companyId } });
    if (!before) throw notFound("Company not found");
    const { company } = await applyProfile(tx, actor, before, parsed, "update_profile");
    return serialize(company);
  });
}

// ───────────── Excel / CSV ─────────────

const TARGETS: TargetField[] = PROFILE_FIELDS.map((f) => ({ key: f.name, label: f.label, required: !!f.required, type: f.type }));

function describe(err: unknown): string[] {
  if (err instanceof ZodError) return err.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));
  if (err instanceof HttpError) return [err.message];
  if (err instanceof Error) return [err.message];
  return [String(err)];
}

type File = { buf: Buffer; name: string };

/** Prefer a sheet called "Companies" / "الشركات" / "Profiles"; otherwise the first sheet. */
function profileSheet(requested?: string) {
  return (names: string[]) => requested ?? names.find((n) => /^(companies|company profiles?|profiles?|الشركات)$/i.test(n.trim())) ?? names[0];
}

export async function previewProfileImport(actor: Actor, file: File, sheet?: string) {
  assertFounder(actor);
  const parsed = parseWorkbook(file.buf, file.name, profileSheet(sheet));
  return {
    sheetNames: parsed.sheetNames,
    sheet: parsed.sheet,
    headers: parsed.headers,
    sample: parsed.rows.slice(0, 10),
    totalRows: parsed.rows.length,
    targets: TARGETS,
    mapping: autoDetect(parsed.headers, PROFILE_FIELDS, TARGETS),
  };
}

export async function validateProfileImport(actor: Actor, file: File, mapping: Record<string, string>, sheet?: string) {
  assertFounder(actor);
  if (!Object.values(mapping).includes("company")) throw badRequest("Map the Company column (slug, name or Arabic name)");
  const parsed = parseWorkbook(file.buf, file.name, profileSheet(sheet));
  const companies = await db.company.findMany();
  const match = companyMatcher(companies);
  const seen = new Map<string, number>();
  const errors: RowError[] = [];
  const valid: { row: number; company: Company; input: ProfileInput }[] = [];
  for (const [i, raw] of parsed.rows.entries()) {
    const rowNo = i + 2;
    try {
      const mapped = applyMapping(raw, mapping);
      const ident = String(mapped.company ?? "").trim();
      if (!ident) throw badRequest("Company is empty");
      const hit = match(ident);
      if (!hit) throw badRequest(`Unknown company "${ident}"`);
      if (seen.has(hit.id)) throw badRequest(`${hit.name} already appears on row ${seen.get(hit.id)}`);
      seen.set(hit.id, rowNo);
      delete mapped.company;
      const input = profileSchema.parse(mapped);
      valid.push({ row: rowNo, company: companies.find((c) => c.id === hit.id)!, input });
    } catch (e) {
      errors.push({ row: rowNo, errors: describe(e) });
    }
  }
  return { parsed, valid, errors };
}

export async function commitProfileImport(actor: Actor, file: File, mapping: Record<string, string>, opts: { sheet?: string; mode: "valid_only" | "all_or_nothing" }) {
  const { parsed, valid, errors } = await validateProfileImport(actor, file, mapping, opts.sheet);
  if (opts.mode === "all_or_nothing" && errors.length) return { committed: 0, updated: 0, errors, totalRows: parsed.rows.length };
  const updated = await db.$transaction(async (tx) => {
    let n = 0;
    for (const v of valid) {
      // Re-read inside the transaction so the audit "before" is exact.
      const before = await tx.company.findUniqueOrThrow({ where: { id: v.company.id } });
      if ((await applyProfile(tx, actor, before, v.input, "import_profile")).changed) n++;
    }
    await audit(tx, { actorId: actor.id, action: "import", entity: "company-profiles", after: { fileName: file.name, rows: valid.length, updated: n, skipped: errors.length, mapping }, ip: actor.ip });
    return n;
  });
  return { committed: valid.length, updated, errors, totalRows: parsed.rows.length };
}

/** Round-trippable export: the headers are the importer's own labels. */
export async function exportCompanyProfiles(actor: Actor, format: "csv" | "xlsx") {
  assertFounder(actor);
  const companies = await db.company.findMany({ orderBy: { createdAt: "asc" } });
  const header = PROFILE_FIELDS.map((f) => f.label);
  const rows = companies.map((c) =>
    PROFILE_FIELDS.map((f) => {
      if (f.name === "company") return c.slug;
      const v = (c as Record<string, unknown>)[f.name];
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      return v === null || v === undefined ? "" : (v as string | number);
    }),
  );
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  await db.$transaction((tx) => audit(tx, { actorId: actor.id, action: "export", entity: "company-profiles", after: { rows: rows.length, format }, ip: actor.ip }));
  if (format === "csv") return { body: Buffer.from("\uFEFF" + XLSX.utils.sheet_to_csv(ws), "utf8"), contentType: "text/csv; charset=utf-8", ext: "csv" };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Companies");
  return { body: XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: "xlsx" };
}
