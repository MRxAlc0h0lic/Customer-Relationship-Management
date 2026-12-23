import "server-only";
import { Prisma } from "@prisma/client";
import type { Tx } from "../db";
import type { CompanyCtx } from "../context";
import { badRequest, forbidden } from "../errors";
import { can } from "@/lib/rbac";
import { SEGMENT_LABELS, segmentAllowed, type TargetSegment } from "@/lib/companies";

type Data = Record<string, unknown>;

export interface HookArgs {
  tx: Tx;
  ctx: CompanyCtx;
  data: Data;
  /** Existing record for updates. */
  before?: Data;
}

export interface ResourceHooks {
  /**
   * Side-effect-free business rules. Runs for API writes and for every importer row during the
   * dry-run, so spreadsheet errors are reported per row instead of aborting the commit.
   */
  validate?: (a: HookArgs & { mode: "create" | "update" }) => Promise<void> | void;
  /** Mutate `data` before create/update. May throw to reject. */
  beforeWrite?: (a: HookArgs & { mode: "create" | "update" }) => Promise<void> | void;
  afterCreate?: (a: HookArgs & { record: Data }) => Promise<void> | void;
  afterDelete?: (a: { tx: Tx; ctx: CompanyCtx; record: Data }) => Promise<void> | void;
}

/** Referral commission rates by upline level: level 1 uses the affiliate's own rate. */
export const UPLINE_RATES = [null, 5, 2] as const;

const merged = (a: HookArgs) => ({ ...(a.before ?? {}), ...a.data });

/** A lead / account must fit the company's target segment (e.g. Plan B is B2B-only). */
function assertSegment(ctx: CompanyCtx, record: TargetSegment, what: string) {
  const company = ctx.company.targetSegment as TargetSegment;
  if (!segmentAllowed(company, record)) {
    throw badRequest(`${ctx.company.name} targets ${SEGMENT_LABELS[company]} only; a ${SEGMENT_LABELS[record]} ${what} is not allowed`);
  }
}

export const HOOKS: Record<string, ResourceHooks> = {
  leads: {
    validate({ ctx, data, before, mode }) {
      const company = ctx.company.targetSegment as TargetSegment;
      // Single-segment companies get their segment by default; B2B + B2C companies may leave it open.
      if (mode === "create" && !data.segment && company !== "B2B_AND_B2C") data.segment = company;
      const seg = (data.segment ?? before?.segment) as TargetSegment | null | undefined;
      if (seg && data.segment !== undefined) assertSegment(ctx, seg, "lead");
    },
  },
  accounts: {
    validate({ ctx, data }) {
      if (data.clientType === "INDIVIDUAL") assertSegment(ctx, "B2C", "individual client account");
      if (data.clientType === "CORPORATE") assertSegment(ctx, "B2B", "corporate account");
    },
  },
  deals: {
    async beforeWrite({ tx, ctx, data, before, mode }) {
      let pipelineId: string | undefined = (data.pipelineId as string | undefined) ?? undefined;
      if (!pipelineId && data.stageId) {
        // A stage alone identifies its pipeline (e.g. imports that only name the stage).
        const s = await tx.pipelineStage.findFirst({ where: { id: data.stageId as string, pipeline: { companyId: ctx.company.id } } });
        pipelineId = s?.pipelineId;
      }
      pipelineId ??= before?.pipelineId as string | undefined;
      if (!pipelineId) {
        const p = await tx.pipeline.findFirst({ where: { companyId: ctx.company.id, deletedAt: null }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
        if (!p) throw badRequest("This company has no pipeline configured");
        pipelineId = p.id;
      }
      data.pipelineId = pipelineId;
      let stageId: string | undefined = (data.stageId as string | undefined) ?? (data.pipelineId !== before?.pipelineId ? undefined : (before?.stageId as string | undefined));
      if (!stageId) {
        const first = await tx.pipelineStage.findFirst({ where: { pipelineId }, orderBy: { order: "asc" } });
        if (!first) throw badRequest("Pipeline has no stages");
        stageId = first.id;
      }
      const stage = await tx.pipelineStage.findFirst({ where: { id: stageId, pipelineId } });
      if (!stage) throw badRequest("Stage does not belong to the selected pipeline");
      data.stageId = stage.id;
      if (mode === "create" || data.stageId !== before?.stageId) data.status = stage.isWon ? "WON" : stage.isLost ? "LOST" : "OPEN";
    },
  },

  activities: {
    validate({ ctx, data }) {
      // Linking a task to a contract reveals that the contract exists; only people who may read
      // contracts in this company can set the link.
      if (data.contractId && !can({ role: ctx.role, canViewContracts: ctx.canViewContracts }, "contracts", "read")) {
        throw forbidden("You do not have access to contracts in this company");
      }
    },
    beforeWrite({ data, before }) {
      if (data.status === undefined) return;
      if (data.status === "DONE" && before?.status !== "DONE") data.completedAt = new Date();
      if (data.status !== "DONE") data.completedAt = null;
    },
  },

  invoices: {
    beforeWrite({ data, before }) {
      const m = merged({ data, before } as HookArgs);
      if (m.dueDate && m.issueDate && new Date(m.dueDate as string) < new Date(m.issueDate as string)) throw badRequest("Due date cannot be before issue date");
      if (data.status === "PAID" && before?.status !== "PAID") data.paidAt = new Date();
      if (data.status && data.status !== "PAID") data.paidAt = null;
    },
  },

  commissions: {
    beforeWrite({ data, before }) {
      if (data.status === "PAID" && before?.status !== "PAID") data.paidAt = new Date();
    },
  },

  checklist: {
    beforeWrite({ data, before }) {
      if (data.done === true && !before?.done) data.doneAt = new Date();
      if (data.done === false) data.doneAt = null;
    },
  },

  cohorts: {
    beforeWrite(a) {
      const m = merged(a);
      if (Number(m.enrolled ?? 0) > Number(m.seats ?? 0)) throw badRequest("Enrolled cannot exceed seats");
      if (m.endDate && m.startDate && new Date(m.endDate as string) < new Date(m.startDate as string)) throw badRequest("End date is before start date");
    },
  },

  contracts: {
    beforeWrite(a) {
      const m = merged(a);
      if (m.endDate && m.startDate && new Date(m.endDate as string) < new Date(m.startDate as string)) throw badRequest("End date is before start date");
      if (a.data.status === "TERMINATED" && a.before?.status !== "TERMINATED") a.data.terminatedAt = new Date();
    },
  },

  "pr-campaigns": {
    beforeWrite(a) {
      const m = merged(a);
      if (a.data.status === "ACTIVE" && m.approvalStatus !== "APPROVED" && a.ctx.role !== "FOUNDER_ADMIN") {
        throw badRequest("A PR campaign must be approved before it can go ACTIVE");
      }
    },
  },

  "pr-pitches": {
    async beforeWrite(a) {
      const m = merged(a);
      if (a.data.status && ["SENT", "FOLLOWED_UP"].includes(a.data.status as string) && m.approvalStatus !== "APPROVED") {
        throw badRequest("A pitch must be approved before it is sent");
      }
      if (a.data.status === "SENT" && !a.before?.sentAt) a.data.sentAt = new Date();
      // pitch must reference a campaign and media contact of the same company (checked by refs); also
      // block pitching under a frozen campaign.
      const campaignId = m.campaignId as string | undefined;
      if (campaignId) {
        const c = await a.tx.prCampaign.findFirst({ where: { id: campaignId, companyId: a.ctx.company.id } });
        if (c?.isFrozen && a.ctx.role !== "FOUNDER_ADMIN") throw badRequest("Campaign is frozen by the Founder");
      }
    },
  },

  affiliates: {
    async beforeWrite({ tx, ctx, data, before }) {
      const parentId = data.parentId as string | undefined;
      if (!parentId) return;
      if (before && parentId === before.id) throw badRequest("An affiliate cannot be its own upline");
      // Walk up the tree to prevent cycles.
      let cursor: string | null = parentId;
      for (let i = 0; cursor && i < 50; i++) {
        if (before && cursor === before.id) throw badRequest("Referral tree cycle detected");
        const p: { parentId: string | null } | null = await tx.affiliate.findFirst({ where: { id: cursor, companyId: ctx.company.id }, select: { parentId: true } });
        cursor = p?.parentId ?? null;
      }
    },
  },

  conversions: {
    beforeWrite({ data, mode }) {
      if (mode === "create" && !data.convertedAt) data.convertedAt = new Date();
    },
    /** Generate the multi-level referral commissions for a new conversion. */
    async afterCreate({ tx, ctx, record }) {
      const amount = new Prisma.Decimal(record.amount as Prisma.Decimal.Value);
      let affiliate = await tx.affiliate.findFirst({ where: { id: record.affiliateId as string, companyId: ctx.company.id } });
      for (let level = 1; affiliate && level <= UPLINE_RATES.length; level++) {
        if (affiliate.status === "ACTIVE" && !affiliate.deletedAt) {
          const rate = level === 1 ? affiliate.commissionRate : new Prisma.Decimal(UPLINE_RATES[level - 1]!);
          await tx.commission.create({
            data: {
              companyId: ctx.company.id,
              affiliateId: affiliate.id,
              conversionId: record.id as string,
              level,
              rate,
              amount: amount.mul(rate).div(100).toDecimalPlaces(2),
              createdById: ctx.actor.id,
            },
          });
        }
        affiliate = affiliate.parentId ? await tx.affiliate.findFirst({ where: { id: affiliate.parentId, companyId: ctx.company.id } }) : null;
      }
    },
    async afterDelete({ tx, ctx, record }) {
      await tx.commission.updateMany({
        where: { conversionId: record.id as string, companyId: ctx.company.id, status: { in: ["PENDING", "APPROVED"] } },
        data: { status: "REJECTED" },
      });
    },
  },

  revisions: {
    async beforeWrite({ tx, ctx, data, mode }) {
      if (mode !== "create") return;
      const d = await tx.deliverable.findFirst({ where: { id: data.deliverableId as string, companyId: ctx.company.id } });
      if (!d) throw badRequest("Deliverable not found");
      const updated = await tx.deliverable.update({
        where: { id: d.id },
        data: { revisionCount: { increment: 1 }, status: "REVISION" },
      });
      data.version = updated.revisionCount;
    },
  },
};
