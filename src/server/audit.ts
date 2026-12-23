import "server-only";
import { Prisma } from "@prisma/client";
import type { Tx } from "./db";

const REDACT = new Set(["passwordHash", "tokenHash"]);

/** Recursively convert Prisma values (Decimal, Date, BigInt) into plain JSON values. */
function normalize(v: unknown, redact: "mask" | "drop"): unknown {
  if (v === null || v === undefined) return v;
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Date) return v.toISOString();
  if (Prisma.Decimal.isDecimal(v)) return (v as Prisma.Decimal).toNumber();
  if (Array.isArray(v)) return v.map((x) => normalize(x, redact));
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (REDACT.has(k)) {
        if (redact === "mask") out[k] = "[redacted]";
        continue;
      }
      out[k] = normalize(val, redact);
    }
    return out;
  }
  return v;
}

export function toJson(value: unknown): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null;
  return normalize(value, "mask") as Prisma.InputJsonValue;
}

/** Field-level diff of two JSON snapshots: { field: { from, to } }. */
export function computeDiff(before: unknown, after: unknown): Record<string, { from: unknown; to: unknown }> {
  const a = (toJson(before) ?? {}) as Record<string, unknown>;
  const b = (toJson(after) ?? {}) as Record<string, unknown>;
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key === "updatedAt") continue;
    if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) out[key] = { from: a[key] ?? null, to: b[key] ?? null };
  }
  return out;
}

export interface AuditInput {
  actorId: string | null;
  companyId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
}

export async function audit(tx: Tx, input: AuditInput) {
  const diff = input.before !== undefined || input.after !== undefined ? computeDiff(input.before, input.after) : undefined;
  await tx.auditLog.create({
    data: {
      actorId: input.actorId,
      companyId: input.companyId ?? null,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      before: toJson(input.before) ?? Prisma.JsonNull,
      after: toJson(input.after) ?? Prisma.JsonNull,
      diff: diff ? (toJson(diff) ?? Prisma.JsonNull) : Prisma.JsonNull,
      ip: input.ip ?? null,
    },
  });
}

/** Serialize Prisma output for API responses (Decimal -> number). */
export function serialize<T>(value: T): T {
  return normalize(value, "drop") as T;
}
