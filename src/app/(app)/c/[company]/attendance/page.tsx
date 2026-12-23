import { pageCompanyCtx } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { isCompanyAdmin } from "@/server/services/attendance";
import { PageHeader } from "@/components/ui";
import { AttendancePanel } from "@/components/attendance-panel";

export default async function AttendancePage({ params }: { params: Promise<{ company: string }> }) {
  const ctx = await pageCompanyCtx((await params).company);
  const { t } = await getPrefs();
  const admin = isCompanyAdmin(ctx);
  return (
    <>
      <PageHeader kicker={ctx.company.name} title={t("att.title")} subtitle={admin ? t("att.subAdmin") : t("att.sub")} />
      <AttendancePanel company={ctx.company.slug} isAdmin={admin} canClock={!ctx.paused || ctx.role === "FOUNDER_ADMIN"} />
    </>
  );
}
