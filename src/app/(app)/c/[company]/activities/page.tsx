import { getPrefs } from "@/server/prefs";
import { pageCompanyCtx } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { ResourceSection } from "@/components/resource-page";

export default async function ActivitiesPage({ params }: { params: Promise<{ company: string }> }) {
  const { t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  return (
    <>
      <PageHeader kicker={ctx.company.name} title={t("ph.act.t")} subtitle={t("ph.act.s")} />
      <ResourceSection ctx={ctx} resourceKey="activities" initialFilters={{ status: "OPEN" }} />
    </>
  );
}
