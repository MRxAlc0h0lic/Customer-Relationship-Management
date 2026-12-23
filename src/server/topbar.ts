import "server-only";
import { can } from "@/lib/rbac";
import { COMPANY_META, type CompanyKind } from "@/lib/companies";
import type { TopBarCompany } from "@/components/top-bar";
import type { companiesForActor } from "./http";

type Companies = Awaited<ReturnType<typeof companiesForActor>>;

/** Company list for the top bar, with what the quick-create menu may offer in each workspace. */
export function topBarCompanies(companies: Companies): TopBarCompany[] {
  return companies.map((c) => {
    const s = { role: c.role };
    const writable = !c.operationsPaused || c.role === "FOUNDER_ADMIN";
    return {
      slug: c.slug,
      name: c.name,
      color: c.color,
      role: c.role,
      suspended: c.suspended,
      canCreateCrm: writable && can(s, "crm", "create"),
      canCreateTasks: writable && can(s, "activity", "create"),
      hasAccounts: COMPANY_META[c.kind as CompanyKind].modules.includes("accounts"),
    };
  });
}
