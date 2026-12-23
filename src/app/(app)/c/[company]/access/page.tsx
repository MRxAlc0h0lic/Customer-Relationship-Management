import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { AccessAdmin } from "@/components/access-admin";

export default async function AccessPage({ params }: { params: Promise<{ company: string }> }) {
  const ctx = await pageCompanyCtx((await params).company);
  if (ctx.role !== "FOUNDER_ADMIN" && ctx.role !== "COMPANY_ADMIN") notFound();
  return (
    <>
      <PageHeader
        kicker={`${ctx.company.name} · administration`}
        title="Users & access"
        subtitle="Allow emails to join this company, enable or disable members, change roles and reset passwords. Every change is recorded in the audit log."
      />
      <AccessAdmin company={ctx.company.slug} companyName={ctx.company.name} isFounder={ctx.role === "FOUNDER_ADMIN"} selfId={ctx.actor.id} />
    </>
  );
}
