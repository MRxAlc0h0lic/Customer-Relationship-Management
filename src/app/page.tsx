import Link from "next/link";
import { db } from "@/server/db";
import { companiesForActor, optionalActor } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { ROLE_LABELS } from "@/lib/rbac";
import { COMPANY_META, LIFECYCLE_LABELS, SCALE_LABELS, SEGMENT_LABELS, type CompanyKind } from "@/lib/companies";
import { lifecycleLabel, roleLabel, scaleLabel, segmentLabel, taglineFor } from "@/lib/i18n";
import { compact } from "@/lib/format";
import { Badge } from "@/components/ui";
import { Heartbeat } from "@/components/heartbeat";
import { TopBar } from "@/components/top-bar";
import { topBarCompanies } from "@/server/topbar";
import { isDatabaseError, logDatabaseError } from "@/server/errors";
import { SystemNotice } from "@/components/system-notice";

export const dynamic = "force-dynamic";

/** Everything the launcher reads from the database, in one place so an outage can be caught once. */
async function loadLauncher() {
  const actor = await optionalActor();
  const [all, mine] = await Promise.all([db.company.findMany({ orderBy: { createdAt: "asc" } }), actor ? companiesForActor(actor) : Promise.resolve([])]);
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
  return { actor, all, mine, stats };
}

/**
 * Public company launcher, the entry point of the platform. Anyone sees the six companies (public
 * profile only, no tenant data). Picking one leads to that company's sign-in; once signed in,
 * cards open the workspaces the account can enter and show live figures for them.
 */
export default async function LauncherPage() {
  const { lang, t } = await getPrefs();
  let data: Awaited<ReturnType<typeof loadLauncher>>;
  try {
    data = await loadLauncher();
  } catch (e) {
    if (!isDatabaseError(e)) throw e;
    logDatabaseError("launcher", e);
    return (
      <div className="min-h-screen">
        <TopBar user={null} companies={[]} />
        <SystemNotice
          title={t("sys.downTitle")}
          actions={
            <a href="/" className="btn btn-primary">
              {t("sys.retry")}
            </a>
          }
        >
          <p>{t("sys.downBody")}</p>
        </SystemNotice>
      </div>
    );
  }
  const { actor, all, mine, stats } = data;
  const access = new Map(mine.map((c) => [c.id, c]));
  const byId = Object.fromEntries(stats.map((s) => [s.id, s]));
  const arrow = lang === "ar" ? "←" : "→";

  return (
    <div className="min-h-screen">
      <TopBar
        user={actor ? { name: actor.name, nameAr: actor.nameAr, email: actor.email, isFounder: actor.isFounder } : null}
        companies={topBarCompanies(mine)}
      />
      {actor && <Heartbeat companyIds={Object.fromEntries(mine.map((c) => [c.slug, c.id]))} />}

      <main className="mx-auto max-w-[1500px] px-4 py-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="kicker">{t("launcher.kicker")}</div>
            <h1 className="mt-1 text-2xl font-semibold text-white">{t("launcher.title")}</h1>
            <p className="mt-2 text-sm text-slate-400">{actor ? t("launcher.signedIn", { name: actor.name }) : t("launcher.public")}</p>
          </div>
          {actor?.isFounder && (
            <div className="pill !h-9" role="group" aria-label={t("launcher.workspaces")}>
              <span className="pill-opt" aria-pressed="true">{t("launcher.workspaces")}</span>
              <Link href="/control-tower" className="pill-opt !text-amber-300">{t("launcher.towerLink")} {arrow}</Link>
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
            const title = c.legalName && c.legalName !== c.name ? c.legalName : c.name;
            const card = (
              <>
                <div className="absolute inset-y-0 start-0 w-1" style={{ background: c.color }} />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-500">0{i + 1}</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    {a && <Badge tone="sky">{roleLabel(lang, a.role, ROLE_LABELS[a.role])}</Badge>}
                    {actor && !a && <Badge>{t("launcher.noAccess")}</Badge>}
                    {preLaunch && <Badge tone="violet">{lifecycleLabel(lang, "PRE_LAUNCH", LIFECYCLE_LABELS.PRE_LAUNCH)}</Badge>}
                    {actor && c.operationsPaused && <Badge tone="amber">{t("launcher.opsPaused")}</Badge>}
                    {a?.suspended && <Badge tone="rose">{t("launcher.suspended")}</Badge>}
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color, boxShadow: `0 0 10px ${c.color}` }} />
                  <h2 className="text-lg font-semibold leading-tight text-white" dir="ltr">{title}</h2>
                </div>
                <p className="mt-1.5 text-sm text-slate-400">{taglineFor(lang, c.kind, meta.tagline)}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge>{segmentLabel(lang, c.targetSegment, SEGMENT_LABELS[c.targetSegment])}</Badge>
                  {c.foundedYear && <Badge>{t("launcher.est", { year: c.foundedYear })}</Badge>}
                  {actor && c.scaleTier === "LARGE_DB" && <Badge tone="sky">{scaleLabel(lang, "LARGE_DB", SCALE_LABELS.LARGE_DB)}</Badge>}
                </div>
                {s && (
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-ink-700 pt-3 text-sm">
                    <div><div className="text-[11px] text-slate-500">{t("launcher.openDeals")}</div><div className="font-mono text-white">{s.openDeals}</div></div>
                    <div><div className="text-[11px] text-slate-500">{t("launcher.pipeline")}</div><div className="font-mono text-white">{compact(s.pipeline)}</div></div>
                    <div><div className="text-[11px] text-slate-500">{t("launcher.myTasks")}</div><div className="font-mono text-white">{s.myTasks}</div></div>
                  </div>
                )}
                {actor && !canEnter && <p className="mt-4 text-xs text-slate-500">{a?.suspended ? t("launcher.suspendedNote") : t("launcher.notMemberNote")}</p>}
                <div className={`btn-ghost mt-4 w-full ${href ? "group-hover:border-accent/60 group-hover:text-white" : "cursor-not-allowed opacity-50"}`}>
                  {canEnter ? `${t("launcher.enter")} ${arrow}` : !actor ? `${t("launcher.signInTo", { name: c.name })} ${arrow}` : t("launcher.locked")}
                </div>
              </>
            );
            return href ? (
              <Link key={c.id} href={href} className="panel group relative block overflow-hidden p-5 transition hover:border-accent/50 hover:shadow-glow" aria-label={canEnter ? t("launcher.enter") + ": " + c.name : t("launcher.signInTo", { name: c.name })}>
                {card}
              </Link>
            ) : (
              <div key={c.id} className="panel relative overflow-hidden p-5" aria-disabled>
                {card}
                <Link href={`/login?company=${c.slug}`} className="mt-2 block text-center text-xs text-accent hover:underline">{t("launcher.otherAccount")}</Link>
              </div>
            );
          })}
        </div>
        {actor && mine.length === 0 && <p className="mt-6 text-sm text-slate-400">{t("launcher.noCompanies")}</p>}
      </main>
    </div>
  );
}
