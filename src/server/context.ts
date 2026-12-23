import "server-only";
import type { Company, UserCompanyMembership } from "@prisma/client";
import { db } from "./db";
import { forbidden, locked, notFound } from "./errors";
import { can, isOwnershipScoped, type Action, type EffectiveRole, type PermissionGroup } from "@/lib/rbac";

/** The authenticated principal, independent of any company. */
export interface Actor {
  id: string;
  email: string;
  name: string;
  /** Arabic display name, when set. */
  nameAr?: string | null;
  isFounder: boolean;
  mustResetPassword: boolean;
  memberships: Pick<UserCompanyMembership, "companyId" | "role" | "isSuspended" | "pausedOperations" | "canViewContracts">[];
  sessionId?: string;
  ip?: string | null;
}

/** An actor operating inside one company (tenant). Every tenant query is scoped by `company.id`. */
export interface CompanyCtx {
  actor: Actor;
  company: Company;
  role: EffectiveRole;
  canViewContracts: boolean;
  /** Mutations are blocked for non-founders when true. */
  paused: boolean;
}

export async function loadActor(userId: string, extra?: { sessionId?: string; ip?: string | null }): Promise<Actor | null> {
  const user = await db.user.findUnique({ where: { id: userId }, include: { memberships: true } });
  if (!user || user.deletedAt || user.isSuspended) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    nameAr: user.nameAr,
    isFounder: user.systemRole === "FOUNDER_ADMIN",
    mustResetPassword: user.mustResetPassword,
    memberships: user.memberships,
    ...extra,
  };
}

/**
 * Resolve (and authorise) a company context. Founders may enter any company;
 * everyone else needs a non-suspended membership. Unknown companies and companies the
 * actor cannot enter both yield 404 so tenant existence is not leaked.
 */
export async function companyCtx(actor: Actor, companyIdOrSlug: string): Promise<CompanyCtx> {
  const company = await db.company.findFirst({ where: { OR: [{ id: companyIdOrSlug }, { slug: companyIdOrSlug }] } });
  if (!company) throw notFound("Company not found");
  if (actor.mustResetPassword) throw forbidden("Password reset required");
  if (actor.isFounder) {
    return { actor, company, role: "FOUNDER_ADMIN", canViewContracts: true, paused: false };
  }
  const m = actor.memberships.find((x) => x.companyId === company.id);
  if (!m) throw notFound("Company not found");
  if (m.isSuspended) throw forbidden("Your access to this company is suspended");
  return {
    actor,
    company,
    role: m.role,
    canViewContracts: m.canViewContracts,
    paused: company.operationsPaused || m.pausedOperations,
  };
}

export function assertCan(ctx: CompanyCtx, group: PermissionGroup, action: Action) {
  if (!can({ role: ctx.role, canViewContracts: ctx.canViewContracts }, group, action)) {
    throw forbidden(`Role ${ctx.role} cannot ${action} ${group}`);
  }
}

/** Blocks writes while the company or the member's operations are paused by the founder. */
export function assertNotPaused(ctx: CompanyCtx) {
  if (ctx.role === "FOUNDER_ADMIN") return;
  if (ctx.paused) {
    throw locked(
      ctx.company.operationsPaused
        ? `Operations for ${ctx.company.name} are paused by the Founder${ctx.company.pausedReason ? `: ${ctx.company.pausedReason}` : ""}`
        : "Your operations have been paused by the Founder",
    );
  }
}

/**
 * Ownership guard for SALES / ORGANIZER: they may only change records where one of the
 * owner fields points at them.
 */
export function assertOwnership(ctx: CompanyCtx, record: Record<string, unknown>, ownerFields: string[] | undefined) {
  if (!isOwnershipScoped(ctx.role)) return;
  const fields = ownerFields?.length ? ownerFields : ["createdById"];
  if (!fields.some((f) => record[f] === ctx.actor.id)) {
    throw forbidden("You can only modify records you own or are assigned to");
  }
}

export function assertFounder(actor: Actor) {
  if (!actor.isFounder) throw forbidden("Founder Admin only");
}
