import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { can } from "@/lib/rbac";
import { PageHeader } from "@/components/ui";
import { ResourceSection } from "@/components/resource-page";

export default async function ContractsPage({ params }: { params: Promise<{ company: string }> }) {
  const ctx = await pageCompanyCtx((await params).company);
  if (!can({ role: ctx.role, canViewContracts: ctx.canViewContracts }, "contracts", "read")) notFound();
  return (
    <>
      <PageHeader
        kicker={ctx.company.name}
        title="Contracts — employees, partners, vendors & sponsors"
        subtitle={ctx.role === "FOUNDER_ADMIN" ? "Founder access: create, edit, renew and terminate." : "Read-only access granted by the Founder."}
      />
      <ResourceSection ctx={ctx} resourceKey="contracts" />
    </>
  );
}
