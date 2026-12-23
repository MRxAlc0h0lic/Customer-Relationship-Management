import { pageCompanyCtx } from "@/server/http";
import { tablePerms } from "@/server/perms";
import { PageHeader } from "@/components/ui";
import { ResourceSection } from "@/components/resource-page";
import { Tabs } from "@/components/tabs";
import { Kanban } from "@/components/kanban";

export default async function PipelinePage({ params, searchParams }: { params: Promise<{ company: string }>; searchParams: Promise<{ view?: string }> }) {
  const ctx = await pageCompanyCtx((await params).company);
  const view = (await searchParams).view === "table" ? "table" : "board";
  const perms = tablePerms(ctx, "crm");
  return (
    <>
      <PageHeader kicker={ctx.company.name} title="Pipeline & deals" subtitle="Drag deals between stages. Won / lost stages close the deal automatically." />
      <Tabs param="view" active={view} tabs={[{ key: "board", label: "Kanban" }, { key: "table", label: "Table" }]} />
      <div className="mt-4">
        {view === "board" ? <Kanban company={ctx.company.slug} canEdit={perms.update} isFounder={perms.isFounder} /> : <ResourceSection ctx={ctx} resourceKey="deals" />}
      </div>
    </>
  );
}
