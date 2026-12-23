import "server-only";
import { db } from "../db";
import { assertCan, companyCtx, type Actor, type CompanyCtx } from "../context";
import { serialize } from "../audit";
import { RESOURCES } from "@/lib/resources";
import { resolveLabels } from "./refs";
import { redactLabels } from "./resource";
import { companiesForActor } from "../http";

export const BUCKETS = ["overdue", "today", "upcoming", "completed"] as const;
export type Bucket = (typeof BUCKETS)[number];
export const asBucket = (v: string | null | undefined): Bucket => ((BUCKETS as readonly string[]).includes(v ?? "") ? (v as Bucket) : "today");

type Where = Record<string, unknown>;
const LINK_FIELDS = ["leadId", "dealId", "contactId", "contractId", "eventId"] as const;
export type LinkField = (typeof LINK_FIELDS)[number];

/**
 * Day boundaries in the viewer's time zone. `tzOffset` is the browser's Date#getTimezoneOffset()
 * (minutes, UTC minus local), so "today" means the user's calendar day, not the server's.
 */
export function dayWindow(tzOffset: number, now = new Date()) {
  const off = Number.isFinite(tzOffset) && Math.abs(tzOffset) <= 14 * 60 ? tzOffset : 0;
  const local = new Date(now.getTime() - off * 60_000);
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const start = new Date(startLocal + off * 60_000);
  return { now, start, end: new Date(start.getTime() + 86_400_000) };
}

function bucketWhere(bucket: Bucket, w: ReturnType<typeof dayWindow>): Where {
  switch (bucket) {
    case "overdue":
      return { status: "OPEN", dueAt: { lt: w.now } };
    case "today":
      return { status: "OPEN", dueAt: { gte: w.now, lt: w.end } };
    case "upcoming":
      return { status: "OPEN", OR: [{ dueAt: { gte: w.end } }, { dueAt: null }] };
    case "completed":
      return { status: { in: ["DONE", "CANCELLED"] } };
  }
}

const orderFor = (bucket: Bucket) =>
  bucket === "completed" ? [{ completedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }] : [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }];

export interface TaskQuery {
  bucket: Bucket;
  tzOffset: number;
  /** "me", "unassigned", a user id, or "" for everyone. */
  assignee?: string;
  priority?: string;
  q?: string;
  /** Tasks of one parent record, e.g. { field: "leadId", id }. */
  link?: { field: LinkField; id: string };
  limit?: number;
}

function filters(ctx: CompanyCtx, q: Omit<TaskQuery, "bucket" | "tzOffset">): Where[] {
  const and: Where[] = [];
  if (q.assignee === "me") and.push({ assigneeId: ctx.actor.id });
  else if (q.assignee === "unassigned") and.push({ assigneeId: null });
  else if (q.assignee) and.push({ assigneeId: q.assignee });
  if (q.priority && ["LOW", "MEDIUM", "HIGH", "URGENT"].includes(q.priority)) and.push({ priority: q.priority });
  if (q.q) and.push({ OR: [{ subject: { contains: q.q, mode: "insensitive" } }, { body: { contains: q.q, mode: "insensitive" } }] });
  if (q.link && (LINK_FIELDS as readonly string[]).includes(q.link.field)) and.push({ [q.link.field]: q.link.id });
  return and;
}

/** Company task workspace: one bucket of rows plus the count of every bucket under the same filters. */
export async function listTasks(ctx: CompanyCtx, query: TaskQuery) {
  assertCan(ctx, "activity", "read");
  const w = dayWindow(query.tzOffset);
  const base: Where = { companyId: ctx.company.id, deletedAt: null };
  const and = filters(ctx, query);
  const whereFor = (b: Bucket) => ({ ...base, AND: [...and, bucketWhere(b, w)] });
  const [rows, ...counts] = await Promise.all([
    db.activity.findMany({ where: whereFor(query.bucket), orderBy: orderFor(query.bucket) as never, take: Math.min(query.limit ?? 200, 500) }),
    ...BUCKETS.map((b) => db.activity.count({ where: whereFor(b) })),
  ]);
  const labels = redactLabels(ctx, await resolveLabels(db, ctx.company.id, RESOURCES.activities.fields, rows));
  return {
    bucket: query.bucket,
    rows: serialize(rows),
    labels,
    counts: Object.fromEntries(BUCKETS.map((b, i) => [b, counts[i]])) as Record<Bucket, number>,
    canViewContracts: ctx.canViewContracts,
  };
}

/**
 * "My tasks" across every workspace the actor can enter: assigned to them, or created by them and
 * not assigned to anyone. Each company is opened through companyCtx, so suspended memberships and
 * RBAC are enforced exactly as inside the workspace.
 */
export async function listMyTasks(actor: Actor, query: { bucket: Bucket; tzOffset: number; limit?: number }) {
  const w = dayWindow(query.tzOffset);
  const companies = (await companiesForActor(actor)).filter((c) => !c.suspended);
  const mine: Where = { OR: [{ assigneeId: actor.id }, { assigneeId: null, createdById: actor.id }] };
  const per = await Promise.all(
    companies.map(async (c) => {
      const ctx = await companyCtx(actor, c.slug).catch(() => null);
      if (!ctx) return null;
      const whereFor = (b: Bucket) => ({ companyId: c.id, deletedAt: null, AND: [mine, bucketWhere(b, w)] });
      const [rows, ...counts] = await Promise.all([
        query.limit === 0 ? Promise.resolve([]) : db.activity.findMany({ where: whereFor(query.bucket), orderBy: orderFor(query.bucket) as never, take: 100 }),
        ...BUCKETS.map((b) => db.activity.count({ where: whereFor(b) })),
      ]);
      const labels = redactLabels(ctx, await resolveLabels(db, c.id, RESOURCES.activities.fields, rows));
      return {
        company: { slug: c.slug, name: c.name, color: c.color },
        rows: serialize(rows).map((r) => ({ ...r, _company: c.slug })),
        labels,
        counts: Object.fromEntries(BUCKETS.map((b, i) => [b, counts[i]])) as Record<Bucket, number>,
      };
    }),
  );
  const ok = per.filter((x): x is NonNullable<typeof x> => !!x);
  const counts = Object.fromEntries(BUCKETS.map((b) => [b, ok.reduce((n, p) => n + p.counts[b], 0)])) as Record<Bucket, number>;
  const rows = ok.flatMap((p) => p.rows);
  const key = (r: Record<string, unknown>) => (query.bucket === "completed" ? -Date.parse(String(r.completedAt ?? r.updatedAt)) : r.dueAt ? Date.parse(String(r.dueAt)) : Number.MAX_SAFE_INTEGER);
  rows.sort((a, b) => key(a) - key(b));
  return {
    bucket: query.bucket,
    rows: rows.slice(0, query.limit ?? 300),
    labels: Object.fromEntries(ok.map((p) => [p.company.slug, p.labels])),
    companies: Object.fromEntries(ok.map((p) => [p.company.slug, p.company])),
    counts,
  };
}
