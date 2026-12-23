import { pageCompanyCtx } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { ResourceSection } from "@/components/resource-page";
import { Tabs } from "@/components/tabs";

const TABS = [
  { key: "pr-campaigns", label: "Campaigns" },
  { key: "pr-media", label: "Media contacts" },
  { key: "pr-pitches", label: "Pitches" },
  { key: "pr-coverage", label: "Coverage" },
  { key: "pr-assets", label: "Press kits & links" },
];

export default async function PrPage({ params, searchParams }: { params: Promise<{ company: string }>; searchParams: Promise<{ tab?: string }> }) {
  const ctx = await pageCompanyCtx((await params).company);
  const requested = (await searchParams).tab;
  const tab = TABS.find((t) => t.key === requested)?.key ?? "pr-campaigns";
  return (
    <>
      <PageHeader kicker={`${ctx.company.name} · PR`} title="PR & media relations" subtitle="Campaigns require admin approval before going active; pitches require approval before sending." />
      <Tabs tabs={TABS} active={tab} />
      <div className="mt-4">
        <ResourceSection key={tab} ctx={ctx} resourceKey={tab} />
      </div>
    </>
  );
}
