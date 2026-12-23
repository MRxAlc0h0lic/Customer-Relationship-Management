import { getPrefs } from "@/server/prefs";
import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { AuditViewer } from "@/components/audit-viewer";

export default async function CompanyAuditPage({ params }: { params: Promise<{ company: string }> }) {
  const { t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  if (ctx.role !== "FOUNDER_ADMIN" && ctx.role !== "COMPANY_ADMIN") notFound();
  return (
    <>
      <PageHeader kicker={ctx.company.name} title={t("ph.audit.t")} subtitle={t("ph.audit.s")} />
      <AuditViewer endpoint={`/api/c/${ctx.company.slug}/audit`} />
    </>
  );
}
