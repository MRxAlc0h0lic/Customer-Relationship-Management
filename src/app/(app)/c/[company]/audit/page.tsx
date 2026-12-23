import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { AuditViewer } from "@/components/audit-viewer";

export default async function CompanyAuditPage({ params }: { params: Promise<{ company: string }> }) {
  const ctx = await pageCompanyCtx((await params).company);
  if (ctx.role !== "FOUNDER_ADMIN" && ctx.role !== "COMPANY_ADMIN") notFound();
  return (
    <>
      <PageHeader kicker={ctx.company.name} title="Audit log" subtitle="Every mutation with before / after diffs." />
      <AuditViewer endpoint={`/api/c/${ctx.company.slug}/audit`} />
    </>
  );
}
