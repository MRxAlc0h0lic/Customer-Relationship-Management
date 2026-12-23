import { pageActor } from "@/server/http";
import { controlTower } from "@/server/services/founder";
import { PageHeader } from "@/components/ui";
import { TowerOverview } from "@/components/tower-overview";

export default async function ControlTowerPage() {
  const actor = await pageActor();
  const data = await controlTower(actor);
  return (
    <>
      <PageHeader kicker="founder control tower" title="Group overview" subtitle="Live across Plan B, Lead Organization, Pixel Studio, Lead Events, HIS and Vibes. Refreshes every 20 seconds." />
      <TowerOverview initial={data as never} />
    </>
  );
}
