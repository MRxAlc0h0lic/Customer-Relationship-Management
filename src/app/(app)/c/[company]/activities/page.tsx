import { pageCompanyCtx } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { ResourceSection } from "@/components/resource-page";

export default async function ActivitiesPage({ params }: { params: Promise<{ company: string }> }) {
  const ctx = await pageCompanyCtx((await params).company);
  return (
    <>
      <PageHeader kicker={ctx.company.name} title="Tasks, notes & follow-ups" subtitle="Calls, meetings, visits, check-ins and follow-ups across contacts, leads and deals." />
      <ResourceSection ctx={ctx} resourceKey="activities" initialFilters={{ status: "OPEN" }} />
    </>
  );
}
