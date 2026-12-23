import Link from "next/link";
import { pageCompanyCtx } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { taglineFor } from "@/lib/i18n";
import { companyDashboard } from "@/server/services/dashboard";
import { compact, dateTime, money } from "@/lib/format";
import { PageHeader, Stat, StatusBadge } from "@/components/ui";

export default async function CompanyDashboard({ params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const ctx = await pageCompanyCtx(company);
  const d = await companyDashboard(ctx);
  const { lang, t } = await getPrefs();
  const maxStage = Math.max(1, ...d.byStage.map((s) => s.value));
  return (
    <>
      <PageHeader kicker={t("dash.kicker")} title={ctx.company.legalName && ctx.company.legalName !== ctx.company.name ? ctx.company.legalName : ctx.company.name} subtitle={taglineFor(lang, ctx.company.kind, ctx.company.tagline)} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label={t("dash.pipelineValue")} value={compact(d.pipelineValue)} hint={t("dash.openDeals", { n: d.openDeals })} />
        <Stat label={t("dash.won")} value={compact(d.wonValue)} hint={t("dash.dealsWon", { n: d.wonDeals })} />
        <Stat label={t("dash.contacts")} value={d.contacts} hint={t("dash.activeLeads", { n: (d.leadsByStatus.NEW ?? 0) + (d.leadsByStatus.CONTACTED ?? 0) + (d.leadsByStatus.QUALIFIED ?? 0) })} />
        <Stat label={t("dash.tasks")} value={d.tasksDue} hint={<span className={d.overdue ? "text-rose-300" : ""}>{t("dash.overdue", { n: d.overdue })}</span>} />
      </div>

      {Object.keys(d.specific).length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Object.entries(d.specific).map(([k, v]) => (
            <Stat key={k} label={k} value={typeof v === "number" && v > 9999 ? compact(v) : v} accent={ctx.company.color} />
          ))}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="panel p-5 xl:col-span-2">
          <div className="kicker mb-4">{t("dash.byStage")}</div>
          {d.byStage.length === 0 ? (
            <p className="text-sm text-slate-500">{t("dash.noDeals")}</p>
          ) : (
            <div className="space-y-2">
              {d.byStage.map((s) => (
                <div key={s.stage} className="grid grid-cols-[140px_1fr_110px] items-center gap-3 text-sm">
                  <span className="truncate text-slate-300">{s.stage}</span>
                  <div className="h-2 rounded bg-ink-700"><div className="h-2 rounded bg-accent" style={{ width: `${(s.value / maxStage) * 100}%` }} /></div>
                  <span className="text-end font-mono text-xs text-slate-400">{money(s.value)} · {s.count}</span>
                </div>
              ))}
            </div>
          )}
          <div className="kicker mb-3 mt-8">{t("dash.pr")}</div>
          <div className="flex flex-wrap gap-4 text-sm">
            {Object.entries(d.prCampaigns).map(([k, v]) => (
              <span key={k} className="flex items-center gap-2"><StatusBadge value={k} /> <span className="font-mono">{v}</span></span>
            ))}
            <span className="text-slate-400">· {t("dash.coverage", { items: d.coverage.items, reach: compact(d.coverage.reach), ave: compact(d.coverage.adValue) })}</span>
          </div>
        </section>
        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="kicker">{t("dash.upcoming")}</div>
            <Link href={`/c/${ctx.company.slug}/activities`} className="text-xs text-accent hover:underline">{t("dash.all")} {lang === "ar" ? "←" : "→"}</Link>
          </div>
          <ul className="space-y-2 text-sm">
            {d.upcoming.length === 0 && <li className="text-slate-500">{t("dash.nothing")}</li>}
            {d.upcoming.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-2 border-b border-ink-700/60 pb-2">
                <span dir="auto" className="text-slate-200">{a.subject}</span>
                <span className={`whitespace-nowrap font-mono text-[11px] ${a.dueAt && new Date(a.dueAt) < new Date() ? "text-rose-300" : "text-slate-400"}`}>{dateTime(a.dueAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
