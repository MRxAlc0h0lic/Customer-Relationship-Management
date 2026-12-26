import "server-only";
import { db } from "../db";
import { serialize } from "../audit";
import { can } from "@/lib/rbac";
import type { CompanyCtx } from "../context";
import { companyAudit } from "./activity-log";

/** Company workspace KPIs; includes company-specific metrics for each tenant kind. */
export async function companyDashboard(ctx: CompanyCtx) {
  const cid = ctx.company.id;
  const now = new Date();
  const base = { companyId: cid, deletedAt: null };
  const [contacts, leadsByStatus, openDeals, wonDeals, tasksDue, overdue, prCampaigns, coverage, upcoming, stages] = await Promise.all([
    db.companyContact.count({ where: base }),
    db.lead.groupBy({ by: ["status"], where: base, _count: true }),
    db.deal.aggregate({ where: { ...base, status: "OPEN" }, _sum: { value: true }, _count: true }),
    db.deal.aggregate({ where: { ...base, status: "WON" }, _sum: { value: true }, _count: true }),
    db.activity.count({ where: { ...base, status: "OPEN", dueAt: { gte: now, lte: new Date(now.getTime() + 7 * 86400000) } } }),
    db.activity.count({ where: { ...base, status: "OPEN", dueAt: { lt: now } } }),
    db.prCampaign.groupBy({ by: ["status"], where: base, _count: true }),
    db.prCoverage.aggregate({ where: base, _sum: { reach: true, adValue: true }, _count: true }),
    db.activity.findMany({ where: { ...base, status: "OPEN", dueAt: { not: null } }, orderBy: { dueAt: "asc" }, take: 8 }),
    db.deal.groupBy({ by: ["stageId"], where: { ...base, status: "OPEN" }, _sum: { value: true }, _count: true }),
  ]);
  const stageNames = Object.fromEntries((await db.pipelineStage.findMany({ where: { id: { in: stages.map((s) => s.stageId) } }, orderBy: { order: "asc" } })).map((s) => [s.id, s.name]));

  const specific: Record<string, number | string> = {};
  const finance = can({ role: ctx.role }, "finance", "read");
  switch (ctx.company.kind) {
    case "PLAN_B": {
      const [cohorts, seats, inv] = await Promise.all([
        db.cohort.count({ where: { ...base, status: { in: ["PLANNED", "ACTIVE"] } } }),
        db.cohort.aggregate({ where: { ...base, status: { in: ["PLANNED", "ACTIVE"] } }, _sum: { seats: true, enrolled: true } }),
        db.invoice.aggregate({ where: { ...base, status: { in: ["SENT", "OVERDUE"] } }, _sum: { amount: true }, _count: true }),
      ]);
      specific["Active cohorts"] = cohorts;
      specific["Seat fill rate"] = seats._sum.seats ? `${Math.round(((seats._sum.enrolled ?? 0) / seats._sum.seats) * 100)}%` : "—";
      if (finance) specific["Outstanding invoices"] = Number(inv._sum.amount ?? 0);
      break;
    }
    case "LEAD_ORG": {
      const [aff, conv, comm] = await Promise.all([
        db.affiliate.count({ where: { ...base, status: "ACTIVE" } }),
        db.conversion.aggregate({ where: base, _sum: { amount: true }, _count: true }),
        db.commission.aggregate({ where: { ...base, status: { in: ["PENDING", "APPROVED"] } }, _sum: { amount: true } }),
      ]);
      specific["Active affiliates"] = aff;
      specific["Conversions"] = conv._count;
      specific["Conversion revenue"] = Number(conv._sum.amount ?? 0);
      if (finance) specific["Unpaid commissions"] = Number(comm._sum.amount ?? 0);
      break;
    }
    case "PIXEL_STUDIO": {
      const [briefs, inReview, revs] = await Promise.all([
        db.creativeBrief.count({ where: { ...base, status: { notIn: ["DELIVERED"] } } }),
        db.deliverable.count({ where: { ...base, status: "IN_REVIEW" } }),
        db.deliverable.aggregate({ where: base, _avg: { revisionCount: true } }),
      ]);
      specific["Open briefs"] = briefs;
      specific["Deliverables in review"] = inReview;
      specific["Avg revisions / deliverable"] = Number((revs._avg.revisionCount ?? 0).toFixed(1));
      break;
    }
    case "LEAD_EVENTS": {
      const [events, sponsors, checklist, attendees] = await Promise.all([
        db.event.count({ where: { ...base, status: { in: ["PLANNING", "CONFIRMED", "LIVE"] } } }),
        db.eventSponsor.aggregate({ where: { ...base, status: { in: ["CONFIRMED", "PAID"] } }, _sum: { amount: true } }),
        db.checklistItem.count({ where: { ...base, done: false } }),
        db.eventAttendee.count({ where: { ...base, checkedInAt: { not: null } } }),
      ]);
      specific["Upcoming events"] = events;
      specific["Sponsorship secured"] = Number(sponsors._sum.amount ?? 0);
      specific["Open checklist items"] = checklist;
      specific["Checked-in attendees"] = attendees;
      break;
    }
    case "VIBES": {
      const [camps, ret] = await Promise.all([
        db.marketingCampaign.aggregate({ where: { ...base, status: "ACTIVE" }, _sum: { spend: true, revenue: true }, _count: true }),
        db.retainer.aggregate({ where: { ...base, status: "ACTIVE" }, _sum: { monthlyFee: true }, _count: true }),
      ]);
      const spend = Number(camps._sum.spend ?? 0);
      const revenue = Number(camps._sum.revenue ?? 0);
      specific["Active campaigns"] = camps._count;
      specific["Blended ROI"] = spend ? `${Math.round(((revenue - spend) / spend) * 100)}%` : "—";
      if (finance) specific["Monthly retainer revenue"] = Number(ret._sum.monthlyFee ?? 0);
      specific["Active retainers"] = ret._count;
      break;
    }
    case "HIS": {
      const accounts = await db.account.count({ where: base });
      const cf = await db.customFieldDef.count({ where: { companyId: cid } });
      specific["Accounts"] = accounts;
      specific["Custom fields configured"] = cf;
      break;
    }
  }

  return serialize({
    contacts,
    leadsByStatus: Object.fromEntries(leadsByStatus.map((l) => [l.status, l._count])),
    pipelineValue: Number(openDeals._sum.value ?? 0),
    openDeals: openDeals._count,
    wonValue: Number(wonDeals._sum.value ?? 0),
    wonDeals: wonDeals._count,
    tasksDue,
    overdue,
    prCampaigns: Object.fromEntries(prCampaigns.map((p) => [p.status, p._count])),
    coverage: { items: coverage._count, reach: coverage._sum.reach ?? 0, adValue: Number(coverage._sum.adValue ?? 0) },
    upcoming,
    byStage: stages.map((s) => ({ stage: stageNames[s.stageId] ?? "—", value: Number(s._sum.value ?? 0), count: s._count })),
    specific,
  });
}

/**
 * Right-hand activity column on the company dashboard: the viewer's own open tasks (soonest first)
 * and, for company admins only, the latest audit entries (via companyAudit, so its RBAC applies).
 */
export async function companyFeed(ctx: CompanyCtx) {
  const mine = { OR: [{ assigneeId: ctx.actor.id }, { assigneeId: null, createdById: ctx.actor.id }] };
  const upcoming = await db.activity.findMany({
    where: { companyId: ctx.company.id, deletedAt: null, status: "OPEN", ...mine },
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 8,
    select: { id: true, subject: true, dueAt: true },
  });
  const isAdmin = ctx.role === "FOUNDER_ADMIN" || ctx.role === "COMPANY_ADMIN";
  let audit: { id: string; action: string; entity: string; actorName: string | null; createdAt: string }[] | null = null;
  if (isAdmin) {
    const page = await companyAudit(ctx, { page: 1 });
    audit = page.rows.slice(0, 8).map((r) => ({ id: r.id, action: r.action, entity: r.entity, actorName: r.actor?.name ?? null, createdAt: new Date(r.createdAt).toISOString() }));
  }
  const now = Date.now();
  return {
    // `overdue` is decided here so server and browser render the same markup (no hydration drift).
    upcoming: upcoming.map((a) => ({ id: a.id, subject: a.subject, dueAt: a.dueAt ? a.dueAt.toISOString() : null, overdue: !!a.dueAt && a.dueAt.getTime() < now })),
    audit,
  };
}
