import { getPrefs } from "@/server/prefs";
import { pageCompanyCtx } from "@/server/http";
import { tablePerms } from "@/server/perms";
import { PageHeader } from "@/components/ui";
import { TasksBoard } from "@/components/tasks-board";

type Bucket = "overdue" | "today" | "upcoming" | "completed";

export default async function TasksPage({ params, searchParams }: { params: Promise<{ company: string }>; searchParams: Promise<{ bucket?: string }> }) {
  const { t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  const perms = tablePerms(ctx, "activity");
  const b = (await searchParams).bucket;
  return (
    <>
      <PageHeader kicker={ctx.company.name} title={t("ph.act.t")} subtitle={t("ph.act.s")} />
      <TasksBoard
        mode="company"
        company={ctx.company.slug}
        selfId={ctx.actor.id}
        canCreate={perms.create}
        canUpdate={perms.update}
        canViewContracts={ctx.canViewContracts}
        initialBucket={(["overdue", "today", "upcoming", "completed"] as const).includes(b as Bucket) ? (b as Bucket) : undefined}
      />
    </>
  );
}
