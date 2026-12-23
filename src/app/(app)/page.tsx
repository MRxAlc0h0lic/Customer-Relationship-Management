import Link from "next/link";
import { db } from "@/server/db";
import { companiesForActor, pageActor } from "@/server/http";
import { ROLE_LABELS } from "@/lib/rbac";
import { COMPANY_META, LIFECYCLE_LABELS, SCALE_LABELS, SEGMENT_LABELS, type CompanyKind } from "@/lib/companies";
import { compact } from "@/lib/format";
import { Badge } from "@/components/ui";

/**
 * Company launcher: the first screen after sign-in. All six companies are shown as their own
 * window; members can enter theirs, other cards stay visible but locked (no tenant data is
 * loaded for them). The Founder also gets a direct switch into the Control Tower.
 */
export default async function LauncherPage() {
  const actor = await pageActor();
  const [all, mine] = await Promise.all([db.company.findMany({ orderBy: { createdAt: "asc" } }), companiesForActor(actor)]);
  const access = new Map(mine.map((c) => [c.id, c]));
  const stats = await Promise.all(
    mine
      .filter((c) => !c.suspended)
      .map(async (c) => {
        const [deals, tasks] = await Promise.all([
          db.deal.aggregate({ where: { companyId: c.id, status: "OPEN", deletedAt: null }, _count: true, _sum: { value: true } }),
          db.activity.count({ where: { companyId: c.id, status: "OPEN", deletedAt: null, OR: [{ assigneeId: actor.id }, { createdById: actor.id }] } }),
        ]);
        return { id: c.id, openDeals: deals._count, pipeline: Number(deals._sum.value ?? 0), myTasks: tasks };
      }),
  );
  const byId = Object.fromEntries(stats.map((s) => [s.id, s]));

  return (
    <main className="mx-auto max-w-[1500px] px-4 py-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="kicker">company launcher</div>
          <h1 className="mt-1 text-2xl font-semibold text-white">Which company workspace do you want to enter?</h1>
          <p className="mt-1 text-sm text-slate-400" dir="rtl">أي مساحة عمل تريد الدخول إليها؟</p>
          <p className="mt-2 text-sm text-slate-400">Welcome, {actor.name.split(" ")[0]}. Every screen and API call inside a workspace is scoped to that company.</p>
        </div>
        {actor.isFounder && (
          <div className="flex items-center gap-1 rounded-lg border border-ink-600 bg-ink-900/60 p-1 text-sm" role="group" aria-label="Destination">
            <span className="rounded-md bg-accent/15 px-3 py-1.5 font-medium text-accent">Company workspaces</span>
            <Link href="/control-tower" className="rounded-md px-3 py-1.5 text-amber-300 hover:bg-amber-400/10">Founder Control Tower →</Link>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {all.map((c) => {
          const meta = COMPANY_META[c.kind as CompanyKind];
          const a = access.get(c.id);
          const s = byId[c.id];
          const canEnter = !!a && !a.suspended;
          const preLaunch = c.lifecycleStatus === "PRE_LAUNCH";
          const card = (
            <>
              <div className="absolute left-0 top-0 h-full w-1" style={{ background: c.color }} />
              <div className="flex items-center gap-1.5 border-b border-ink-700 pb-3" aria-hidden>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                <span className="h-2.5 w-2.5 rounded-full bg-ink-600" />
                <span className="h-2.5 w-2.5 rounded-full bg-ink-600" />
                <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-slate-500">/c/{c.slug}</span>
              </div>
              <div className="mt-3 flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-semibold text-white">{c.name}</div>
                  {c.legalName && c.legalName !== c.name && <div className="text-xs text-slate-300">{c.legalName}</div>}
                  <div className="text-sm text-slate-400" dir="rtl">{c.nameAr}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {a ? <Badge tone="sky">{ROLE_LABELS[a.role]}</Badge> : <Badge>no access</Badge>}
                  {preLaunch && <Badge tone="violet">{LIFECYCLE_LABELS.PRE_LAUNCH}</Badge>}
                  {c.operationsPaused && <Badge tone="amber">ops paused</Badge>}
                  {a?.suspended && <Badge tone="rose">access suspended</Badge>}
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-400">{meta.tagline}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge>{SEGMENT_LABELS[c.targetSegment]}</Badge>
                {c.foundedYear && <Badge>est. {c.foundedYear}</Badge>}
                {c.scaleTier === "LARGE_DB" && <Badge tone="sky">{SCALE_LABELS.LARGE_DB}</Badge>}
                {preLaunch && c.launchDate && <Badge tone="violet">launch {c.launchDate.toISOString().slice(0, 10)}</Badge>}
              </div>
              {s ? (
                <div className="mt-4 grid grid-cols-3 gap-2 font-mono text-sm">
                  <div><div className="text-[10px] uppercase text-slate-500">open deals</div><div className="text-white">{s.openDeals}</div></div>
                  <div><div className="text-[10px] uppercase text-slate-500">pipeline</div><div className="text-white">{compact(s.pipeline)}</div></div>
                  <div><div className="text-[10px] uppercase text-slate-500">my open tasks</div><div className="text-white">{s.myTasks}</div></div>
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-500">{a?.suspended ? "Your access to this workspace is suspended by the Founder." : "You are not a member of this workspace. Ask the Founder for access."}</p>
              )}
              <div className={`btn-ghost mt-4 w-full text-center ${canEnter ? "group-hover:border-accent/60" : "cursor-not-allowed opacity-40"}`}>
                {canEnter ? "Enter workspace →" : "Locked"}
              </div>
            </>
          );
          return canEnter ? (
            <Link key={c.id} href={`/c/${c.slug}`} className="panel group relative block overflow-hidden p-5 transition hover:border-accent/50 hover:shadow-glow" aria-label={`Enter ${c.name} workspace`}>
              {card}
            </Link>
          ) : (
            <div key={c.id} className="panel relative overflow-hidden p-5 opacity-60" aria-disabled>
              {card}
            </div>
          );
        })}
      </div>
      {mine.length === 0 && <p className="mt-6 text-sm text-slate-400">You are not assigned to any company yet. Contact the Founder.</p>}
    </main>
  );
}
