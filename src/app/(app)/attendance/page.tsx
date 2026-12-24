import { getPrefs } from "@/server/prefs";
import { pageActor } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { AttendancePanel } from "@/components/attendance-panel";

/** My attendance for the whole group: one fingerprint, one shift, tagged with the company I work from. */
export default async function MyAttendancePage() {
  await pageActor();
  const { t } = await getPrefs();
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-6">
      <PageHeader kicker={t("task.allWorkspaces")} title={t("att.globalTitle")} subtitle={t("att.globalSub")} />
      <AttendancePanel />
    </main>
  );
}
