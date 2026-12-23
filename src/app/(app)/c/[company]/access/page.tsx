import { getPrefs } from "@/server/prefs";
import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { AccessAdmin } from "@/components/access-admin";

export default async function AccessPage({ params }: { params: Promise<{ company: string }> }) {
  const { t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  if (ctx.role !== "FOUNDER_ADMIN" && ctx.role !== "COMPANY_ADMIN") notFound();
  return (
    <>
      <PageHeader
        kicker={t("ph.admin", { name: ctx.company.name })}
        title={t("ph.access.t")}
        subtitle={t("ph.access.s")}
      />
      <AccessAdmin company={ctx.company.slug} companyName={ctx.company.name} isFounder={ctx.role === "FOUNDER_ADMIN"} selfId={ctx.actor.id} />
    </>
  );
}
