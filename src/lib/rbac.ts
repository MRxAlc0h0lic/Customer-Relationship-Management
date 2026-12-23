// Pure, client-safe RBAC rules. The server enforces these in src/server/context.ts
// and src/server/services/*; the UI only uses them to hide controls.

export type Role = "COMPANY_ADMIN" | "LEADER" | "SALES" | "ORGANIZER" | "VIEWER";
export type EffectiveRole = Role | "FOUNDER_ADMIN";
export const ROLES: Role[] = ["COMPANY_ADMIN", "LEADER", "SALES", "ORGANIZER", "VIEWER"];

export type PermissionGroup = "crm" | "activity" | "ops" | "pr" | "finance" | "contracts" | "settings";
export type Action = "read" | "create" | "update" | "delete" | "approve" | "import" | "export";

const ALL: Role[] = ["COMPANY_ADMIN", "LEADER", "SALES", "ORGANIZER", "VIEWER"];

/** Role grants per permission group. FOUNDER_ADMIN is allowed everything and is not listed. */
export const MATRIX: Record<PermissionGroup, Partial<Record<Action, Role[]>>> = {
  crm: {
    read: ALL,
    create: ["COMPANY_ADMIN", "LEADER", "SALES"],
    update: ["COMPANY_ADMIN", "LEADER", "SALES"],
    delete: ["COMPANY_ADMIN"],
    import: ["COMPANY_ADMIN", "LEADER"],
    export: ["COMPANY_ADMIN", "LEADER"],
  },
  activity: {
    read: ALL,
    create: ["COMPANY_ADMIN", "LEADER", "SALES", "ORGANIZER"],
    update: ["COMPANY_ADMIN", "LEADER", "SALES", "ORGANIZER"],
    delete: ["COMPANY_ADMIN", "LEADER"],
    import: ["COMPANY_ADMIN", "LEADER"],
    export: ["COMPANY_ADMIN", "LEADER"],
  },
  ops: {
    read: ALL,
    create: ["COMPANY_ADMIN", "LEADER", "ORGANIZER"],
    update: ["COMPANY_ADMIN", "LEADER", "ORGANIZER"],
    delete: ["COMPANY_ADMIN"],
    import: ["COMPANY_ADMIN", "LEADER"],
    export: ["COMPANY_ADMIN", "LEADER"],
  },
  pr: {
    read: ALL,
    create: ["COMPANY_ADMIN", "LEADER", "ORGANIZER"],
    update: ["COMPANY_ADMIN", "LEADER", "ORGANIZER"],
    delete: ["COMPANY_ADMIN"],
    approve: ["COMPANY_ADMIN"],
    import: ["COMPANY_ADMIN", "LEADER"],
    export: ["COMPANY_ADMIN", "LEADER"],
  },
  finance: {
    read: ["COMPANY_ADMIN", "LEADER", "SALES"],
    create: ["COMPANY_ADMIN", "LEADER"],
    update: ["COMPANY_ADMIN", "LEADER"],
    delete: ["COMPANY_ADMIN"],
    import: ["COMPANY_ADMIN"],
    export: ["COMPANY_ADMIN"],
  },
  // Contracts are founder-only. Read access can be granted per membership via canViewContracts.
  contracts: {},
  settings: {
    read: ["COMPANY_ADMIN", "LEADER"],
    update: ["COMPANY_ADMIN"],
  },
};

/** Roles whose updates are limited to records they own / created / are assigned to. */
export const OWNERSHIP_SCOPED_ROLES: Role[] = ["SALES", "ORGANIZER"];

export interface PermissionSubject {
  role: EffectiveRole;
  canViewContracts?: boolean;
}

export function can(subject: PermissionSubject, group: PermissionGroup, action: Action): boolean {
  if (subject.role === "FOUNDER_ADMIN") return true;
  if (group === "contracts") return action === "read" && !!subject.canViewContracts;
  const allowed = MATRIX[group][action];
  return !!allowed && allowed.includes(subject.role);
}

export function isOwnershipScoped(role: EffectiveRole): boolean {
  return role !== "FOUNDER_ADMIN" && OWNERSHIP_SCOPED_ROLES.includes(role);
}

export const ROLE_LABELS: Record<EffectiveRole, string> = {
  FOUNDER_ADMIN: "Founder Admin",
  COMPANY_ADMIN: "Company Admin",
  LEADER: "Leader",
  SALES: "Sales",
  ORGANIZER: "Organizer",
  VIEWER: "Viewer",
};
