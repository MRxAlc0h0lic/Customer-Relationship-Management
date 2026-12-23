import "server-only";
import { normalizeSegment } from "@/lib/companies";
import { z, type ZodTypeAny } from "zod";
import type { CustomFieldDef } from "@prisma/client";
import type { FieldDef } from "@/lib/resources";

const empty = (v: unknown) => v === "" || v === null || v === undefined || (typeof v === "string" && v.trim() === "");

/** Treat "", whitespace and null as "not provided" so CSV / form values coerce cleanly. */
function opt<T extends ZodTypeAny>(schema: T) {
  return z.preprocess((v) => (empty(v) ? null : typeof v === "string" ? v.trim() : v), schema.nullable().optional());
}

const toBool = (v: unknown) => {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  const s = String(v).trim().toLowerCase();
  if (["true", "yes", "y", "1", "done", "نعم"].includes(s)) return true;
  if (["false", "no", "n", "0", "لا"].includes(s)) return false;
  return v;
};

/** Accept JS dates, ISO strings, dd/mm/yyyy and Excel serial numbers. */
export function parseDateLike(v: unknown): unknown {
  if (v instanceof Date) return v;
  if (typeof v === "number" && v > 20000 && v < 80000) {
    // Excel serial date (1900 system)
    return new Date(Math.round((v - 25569) * 86400 * 1000));
  }
  if (typeof v === "string") {
    const s = v.trim();
    const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
    if (dmy) return new Date(Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])));
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return v;
}

/** "EGP 1,250.50" -> 1250.5; anything that is not a number after stripping currency text -> NaN. */
const numberLike = (v: unknown) => {
  if (typeof v !== "string") return v;
  const s = v.replace(/[,\s\u066C]/g, "").replace(/^[^\d.-]+|[^\d.]+$/g, "");
  return /^-?\d*\.?\d+$/.test(s) ? Number(s) : NaN;
};

export function fieldSchema(f: FieldDef): ZodTypeAny {
  let base: ZodTypeAny;
  switch (f.type) {
    case "text":
      base = z.string().max(500);
      break;
    case "textarea":
      base = z.string().max(20000);
      break;
    case "email":
      base = z.string().email().max(320).transform((s) => s.toLowerCase());
      break;
    case "url":
      base = z.string().url().max(2000);
      break;
    case "int":
      base = z.preprocess(numberLike, z.number().int().min(-1_000_000_000).max(1_000_000_000));
      break;
    case "money":
      base = z.preprocess(numberLike, z.number().finite().min(-1e12).max(1e12));
      break;
    case "percent":
      base = z.preprocess(numberLike, z.number().min(0).max(100));
      break;
    case "date":
    case "datetime":
      base = z.preprocess(parseDateLike, z.date());
      break;
    case "boolean":
      base = z.preprocess(toBool, z.boolean());
      break;
    case "select":
      base = z.preprocess(
        (v) => (typeof v === "string" ? matchOption(v, f.options ?? []) : v),
        z.enum((f.options ?? [""]) as [string, ...string[]]),
      );
      break;
    case "tags":
      base = z.preprocess(
        (v) => (typeof v === "string" ? v.split(/[,;|،]/).map((t) => t.trim()).filter(Boolean) : v),
        z.array(z.string().max(60)).max(50),
      );
      break;
    case "ref":
    case "user":
      base = z.string().min(1).max(64);
      break;
  }
  // Required: trim, and treat a blank value as missing so "" or "   " cannot satisfy a required field.
  return f.required ? z.preprocess((v) => (typeof v === "string" ? (v.trim() === "" ? undefined : v.trim()) : v), base) : opt(base);
}

/** Case/spacing-insensitive match of a value against enum options ("in progress" -> IN_PROGRESS). */
export function matchOption(v: string, options: string[]): string {
  const norm = (s: string) => s.trim().toUpperCase().replace(/[\s-]+/g, "_");
  const direct = options.find((o) => norm(o) === norm(v));
  if (direct) return direct;
  // Spreadsheet synonyms for customer segments: "Corporate", "أفراد", "B2B & B2C"…
  const seg = normalizeSegment(v);
  if (seg) {
    if (options.includes(seg)) return seg;
    if (seg === "B2B" && options.includes("CORPORATE")) return "CORPORATE";
    if (seg === "B2C" && options.includes("INDIVIDUAL")) return "INDIVIDUAL";
  }
  return v;
}

/** Build a create or update schema from field definitions. Read-only fields are never accepted. */
export function buildSchema(fields: FieldDef[], mode: "create" | "update", withCustomFields: boolean) {
  const shape: Record<string, ZodTypeAny> = {};
  for (const f of fields) {
    if (f.readOnly) continue;
    let s = fieldSchema(f);
    if (mode === "update") s = s.optional();
    else if (!f.required && f.default !== undefined) {
      const d = f.default;
      s = s.transform((v: unknown) => (v === null || v === undefined ? d : v));
    }
    shape[f.name] = s;
  }
  if (withCustomFields) shape.customFields = z.record(z.unknown()).optional();
  return z.object(shape).strip();
}

/** Validate custom field values against the company's definitions. */
export function validateCustomFields(values: Record<string, unknown> | undefined, defs: CustomFieldDef[], mode: "create" | "update") {
  const out: Record<string, unknown> = {};
  const errors: string[] = [];
  const input = values ?? {};
  for (const d of defs) {
    const raw = input[d.key];
    if (empty(raw)) {
      if (d.required && mode === "create") errors.push(`${d.label} is required`);
      continue;
    }
    let v: unknown = raw;
    switch (d.type) {
      case "NUMBER": {
        const n = Number(numberLike(raw));
        if (Number.isNaN(n)) errors.push(`${d.label} must be a number`);
        v = n;
        break;
      }
      case "DATE": {
        const dt = parseDateLike(raw);
        if (!(dt instanceof Date) || Number.isNaN(dt.getTime())) errors.push(`${d.label} must be a date`);
        else v = dt.toISOString().slice(0, 10);
        break;
      }
      case "BOOLEAN": {
        const b = toBool(raw);
        if (typeof b !== "boolean") errors.push(`${d.label} must be yes/no`);
        v = b;
        break;
      }
      case "SELECT": {
        const m = d.options.find((o) => o.toLowerCase() === String(raw).trim().toLowerCase());
        if (!m) errors.push(`${d.label} must be one of: ${d.options.join(", ")}`);
        v = m;
        break;
      }
      default:
        v = String(raw).slice(0, 1000);
    }
    out[d.key] = v;
  }
  return { values: out, errors };
}
