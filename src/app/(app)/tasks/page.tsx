import { getPrefs } from "@/server/prefs";
import { pageActor } from "@/server/http";
import { PageHeader } from "@/components/ui";
import { TasksBoard } from "@/components/tasks-board";

type Bucket = "overdue" | "today" | "upcoming" | "completed";

/** My tasks across every workspace I can open. */
export default async function MyTasksPage({ searchParams }: { searchParams: Promise<{ bucket?: string }> }) {
  const actor = await pageActor();
  const { t } = await getPrefs();
  const b = (await searchParams).bucket;
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-6">
      <PageHeader kicker={t("task.allWorkspaces")} title={t("task.myTasks")} subtitle={t("task.myTasksSub")} />
      <TasksBoard mode="mine" selfId={actor.id} initialBucket={(["overdue", "today", "upcoming", "completed"] as const).includes(b as Bucket) ? (b as Bucket) : undefined} />
    </main>
  );
}
