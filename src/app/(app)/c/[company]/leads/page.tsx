import { pageCompanyCtx } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { ResourceSection } from "@/components/resource-page";

export default async function LeadsPage({ params }: { params: Promise<{ company: string }> }) {
  const ctx = await pageCompanyCtx((await params).company);
  return (
    <>
      <PageHeader kicker={ctx.company.name} title="Leads" subtitle="Capture, qualify and convert leads into pipeline deals." />
      <ResourceSection ctx={ctx} resourceKey="leads" />
    </>
  );
}
