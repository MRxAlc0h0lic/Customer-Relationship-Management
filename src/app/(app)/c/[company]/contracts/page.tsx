import { getPrefs } from "@/server/prefs";
import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { can } from "@/lib/rbac";
import { PageHeader } from "@/components/ui";
import { ResourceSection } from "@/components/resource-page";

export default async function ContractsPage({ params }: { params: Promise<{ company: string }> }) {
  const { t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  if (!can({ role: ctx.role, canViewContracts: ctx.canViewContracts }, "contracts", "read")) notFound();
  return (
    <>
      <PageHeader
        kicker={ctx.company.name}
        title={t("ph.contracts.t")}
        subtitle={ctx.role === "FOUNDER_ADMIN" ? t("ph.contracts.f") : t("ph.contracts.r")}
      />
      <ResourceSection ctx={ctx} resourceKey="contracts" />
    </>
  );
}
