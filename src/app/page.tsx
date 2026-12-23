import Link from "next/link";
import { db } from "@/server/db";
import { companiesForActor, optionalActor } from "@/server/http";
import { ROLE_LABELS } from "@/lib/rbac";
import { COMPANY_META, LIFECYCLE_LABELS, SCALE_LABELS, SEGMENT_LABELS, type CompanyKind } from "@/lib/companies";
import { compact } from "@/lib/format";
import { Badge } from "@/components/ui";
import { UserMenu } from "@/components/user-menu";
import { Heartbeat } from "@/components/heartbeat";

export const dynamic = "force-dynamic";

/**
 * Public company launcher, the entry point of the platform. Anyone sees the six companies (public
 * profile only, no tenant data). Picking one leads to that company's sign-in; once signed in,
 * cards open the workspaces the account can enter and show live figures for them.
 */
export default async function LauncherPage() {
  const actor = await optionalActor();
  const [all, mine] = await Promise.all([db.company.findMany({ orderBy: { createdAt: "asc" } }), actor ? companiesForActor(actor) : Promise.resolve([])]);
  const access = new Map(mine.map((c) => [c.id, c]));
  const stats = actor
    ? await Promise.all(
        mine
          .filter((c) => !c.suspended)
          .map(async (c) => {
            const [deals, tasks] = await Promise.all([
              db.deal.aggregate({ where: { companyId: c.id, status: "OPEN", deletedAt: null }, _count: true, _sum: { value: true } }),
              db.activity.count({ where: { companyId: c.id, status: "OPEN", deletedAt: null, OR: [{ assigneeId: actor.id }, { createdById: actor.id }] } }),
            ]);
            return { id: c.id, openDeals: deals._count, pipeline: Number(deals._sum.value ?? 0), myTasks: tasks };
          }),
      )
    : [];
  const byId = Object.fromEntries(stats.map((s) => [s.id, s]));

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-ink-600/70 bg-ink-950/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent/50 font-mono text-xs text-accent shadow-glow">CT</span>
            <span className="hidden text-sm font-semibold tracking-wide text-white md:inline">CONTROL TOWER</span>
          </Link>
          <div className="ml-auto flex items-center gap-3">
            {actor?.isFounder && <Link href="/control-tower" className="btn-ghost text-xs">Founder Tower</Link>}
            {actor ? <UserMenu name={actor.name} email={actor.email} isFounder={actor.isFounder} /> : <Link href="/login" className="btn-ghost text-xs">Admin sign in</Link>}
          </div>
        </div>
      </header>
      {actor && <Heartbeat companyIds={Object.fromEntries(mine.map((c) => [c.slug, c.id]))} />}

      <main className="mx-auto max-w-[1500px] px-4 py-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="kicker">company launcher</div>
            <h1 className="mt-1 text-2xl font-semibold text-white">Which company workspace do you want to enter?</h1>
            <p className="mt-1 text-sm text-slate-400" dir="rtl">أي مساحة عمل تريد الدخول إليها؟</p>
            <p className="mt-2 text-sm text-slate-400">
              {actor
                ? `Signed in as ${actor.name}. Every screen and API call inside a workspace is scoped to that company.`
                : "Choose a company to sign in. Accounts are created by invitation from a company admin."}
            </p>
          </div>
          {actor?.isFounder && (
            <div className="flex items-center gap-1 rounded-lg border border-ink-600 bg-ink-900/60 p-1 text-sm" role="group" aria-label="Destination">
              <span className="rounded-md bg-accent/15 px-3 py-1.5 font-medium text-accent">Company workspaces</span>
              <Link href="/control-tower" className="rounded-md px-3 py-1.5 text-amber-300 hover:bg-amber-400/10">Founder Control Tower →</Link>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {all.map((c, i) => {
            const meta = COMPANY_META[c.kind as CompanyKind];
            const a = access.get(c.id);
            const s = byId[c.id];
            const canEnter = !!a && !a.suspended;
            const preLaunch = c.lifecycleStatus === "PRE_LAUNCH";
            const href = canEnter ? `/c/${c.slug}` : !actor ? `/login?company=${c.slug}` : null;
            const card = (
              <>
                <div className="absolute left-0 top-0 h-full w-1" style={{ background: c.color }} />
                <div className="flex items-center gap-1.5 border-b border-ink-700 pb-3" aria-hidden>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                  <span className="h-2.5 w-2.5 rounded-full bg-ink-600" />
                  <span className="h-2.5 w-2.5 rounded-full bg-ink-600" />
                  <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-slate-500">0{i + 1} · /c/{c.slug}</span>
                </div>
                <div className="mt-3 flex items-start justify-between gap-2">
                  <div>
                    <div className="text-lg font-semibold text-white">{c.legalName && c.legalName !== c.name ? c.legalName : c.name}</div>
                    <div className="text-sm text-slate-400" dir="rtl">{c.nameAr}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {a && <Badge tone="sky">{ROLE_LABELS[a.role]}</Badge>}
                    {actor && !a && <Badge>no access</Badge>}
                    {preLaunch && <Badge tone="violet">{LIFECYCLE_LABELS.PRE_LAUNCH}</Badge>}
                    {actor && c.operationsPaused && <Badge tone="amber">ops paused</Badge>}
                    {a?.suspended && <Badge tone="rose">access suspended</Badge>}
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-400">{meta.tagline}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge>{SEGMENT_LABELS[c.targetSegment]}</Badge>
                  {c.foundedYear && <Badge>est. {c.foundedYear}</Badge>}
                  {actor && c.scaleTier === "LARGE_DB" && <Badge tone="sky">{SCALE_LABELS.LARGE_DB}</Badge>}
                </div>
                {s && (
                  <div className="mt-4 grid grid-cols-3 gap-2 font-mono text-sm">
                    <div><div className="text-[10px] uppercase text-slate-500">open deals</div><div className="text-white">{s.openDeals}</div></div>
                    <div><div className="text-[10px] uppercase text-slate-500">pipeline</div><div className="text-white">{compact(s.pipeline)}</div></div>
                    <div><div className="text-[10px] uppercase text-slate-500">my open tasks</div><div className="text-white">{s.myTasks}</div></div>
                  </div>
                )}
                {actor && !canEnter && (
                  <p className="mt-4 text-xs text-slate-500">{a?.suspended ? "Your access to this workspace is suspended." : "Your account is not a member of this workspace. Ask its admin for access."}</p>
                )}
                <div className={`btn-ghost mt-4 w-full text-center ${href ? "group-hover:border-accent/60" : "cursor-not-allowed opacity-40"}`}>
                  {canEnter ? "Enter workspace →" : !actor ? `Sign in to ${c.name} →` : "Locked"}
                </div>
              </>
            );
            return href ? (
              <Link key={c.id} href={href} className="panel group relative block overflow-hidden p-5 transition hover:border-accent/50 hover:shadow-glow" aria-label={canEnter ? `Enter ${c.name} workspace` : `Sign in to ${c.name}`}>
                {card}
              </Link>
            ) : (
              <div key={c.id} className="panel relative overflow-hidden p-5 opacity-60" aria-disabled>
                {card}
                <Link href={`/login?company=${c.slug}`} className="mt-2 block text-center text-xs text-accent hover:underline">Use a different account</Link>
              </div>
            );
          })}
        </div>
        {actor && mine.length === 0 && <p className="mt-6 text-sm text-slate-400">Your account is not assigned to any company yet. Ask a company admin.</p>}
      </main>
    </div>
  );
}
