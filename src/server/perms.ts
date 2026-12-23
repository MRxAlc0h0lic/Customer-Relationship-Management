import "server-only";
import { can, type PermissionGroup } from "@/lib/rbac";
import type { CompanyCtx } from "./context";
import type { TablePerms } from "@/components/resource-table";

/** Permissions passed to client components (UI hints only; the API re-checks everything). */
export function tablePerms(ctx: CompanyCtx, group: PermissionGroup): TablePerms {
  const s = { role: ctx.role, canViewContracts: ctx.canViewContracts };
  const writable = !ctx.paused || ctx.role === "FOUNDER_ADMIN";
  return {
    create: writable && can(s, group, "create"),
    update: writable && can(s, group, "update"),
    delete: writable && can(s, group, "delete"),
    approve: writable && can(s, group, "approve"),
    export: can(s, group, "export"),
    isFounder: ctx.role === "FOUNDER_ADMIN",
    isAdmin: ctx.role === "FOUNDER_ADMIN" || ctx.role === "COMPANY_ADMIN",
  };
}
