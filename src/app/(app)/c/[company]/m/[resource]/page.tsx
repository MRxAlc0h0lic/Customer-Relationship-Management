import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { getResource, resourceEnabledFor } from "@/lib/resources";
import { can } from "@/lib/rbac";
import type { CompanyKind } from "@/lib/companies";
import { PageHeader } from "@/components/ui";
import { ResourceSection } from "@/components/resource-page";

export default async function ModulePage({ params }: { params: Promise<{ company: string; resource: string }> }) {
  const { company, resource } = await params;
  const ctx = await pageCompanyCtx(company);
  const { lang } = await getPrefs();
  const def = getResource(resource);
  if (!def || !resourceEnabledFor(def, ctx.company.kind as CompanyKind) || def.group === "contracts") notFound();
  if (!can({ role: ctx.role, canViewContracts: ctx.canViewContracts }, def.group, "read")) notFound();
  return (
    <>
      <PageHeader kicker={ctx.company.name} title={lang === "ar" ? def.labelAr : def.label} />
      <ResourceSection ctx={ctx} resourceKey={def.key} />
    </>
  );
}
