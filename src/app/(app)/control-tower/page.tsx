import { getPrefs } from "@/server/prefs";
import { pageActor } from "@/server/http";
import { controlTower } from "@/server/services/founder";
import { PageHeader } from "@/components/ui";
import { TowerOverview } from "@/components/tower-overview";
import { AttendanceTowerCard } from "@/components/founder-attendance";

export default async function ControlTowerPage() {
  const { t } = await getPrefs();
  const actor = await pageActor();
  const data = await controlTower(actor);
  return (
    <>
      <PageHeader kicker={t("ph.kicker.tower")} title={t("ph.tower.t")} subtitle={t("ph.tower.s")} />
      <AttendanceTowerCard />
      <TowerOverview initial={data as never} />
    </>
  );
}
