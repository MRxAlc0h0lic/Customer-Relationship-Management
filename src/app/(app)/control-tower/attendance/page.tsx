import { getPrefs } from "@/server/prefs";
import { todayYmd } from "@/server/services/attendance";
import { PageHeader } from "@/components/ui";
import { FounderAttendance } from "@/components/founder-attendance";

/** Founder-only (enforced by the Control Tower layout and the API). */
export default async function TowerAttendancePage() {
  const { t } = await getPrefs();
  return (
    <>
      <PageHeader kicker={t("tower.founder")} title={t("att.monitor")} subtitle={t("att.monitorSub")} />
      <FounderAttendance today={todayYmd()} />
    </>
  );
}
