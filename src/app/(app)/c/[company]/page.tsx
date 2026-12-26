import { pageCompanyCtx } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { fieldLabel, statusLabel, taglineFor } from "@/lib/i18n";
import { filterHref } from "@/lib/list-filters";
import { BarPanel, KpiTile } from "@/components/dash";
import { companyDashboard } from "@/server/services/dashboard";
import { compact, money } from "@/lib/format";
import { PageHeader, StatusBadge } from "@/components/ui";
import { TasksBoard } from "@/components/tasks-board";
import { tablePerms } from "@/server/perms";

export default async function CompanyDashboard({ params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const ctx = await pageCompanyCtx(company);
  const d = await companyDashboard(ctx);
  const { lang, t } = await getPrefs();
  const taskPerms = tablePerms(ctx, "activity");
  const base = `/c/${ctx.company.slug}`;
  return (
    <>
      <PageHeader kicker={t("dash.kicker")} title={ctx.company.legalName && ctx.company.legalName !== ctx.company.name ? ctx.company.legalName : ctx.company.name} subtitle={taglineFor(lang, ctx.company.kind, ctx.company.tagline)} />
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiTile tint={ctx.company.color} label={t("dash.pipelineValue")} value={compact(d.pipelineValue)} hint={t("dash.openDeals", { n: d.openDeals })} href={`${base}/pipeline?view=table`} />
        <KpiTile tint="#b9f0e6" label={t("dash.won")} value={compact(d.wonValue)} hint={t("dash.dealsWon", { n: d.wonDeals })} href={filterHref(`${base}/pipeline?view=table`, "status", "WON")} />
        <KpiTile tint="#c9dcff" label={t("dash.contacts")} value={d.contacts} hint={t("dash.activeLeads", { n: (d.leadsByStatus.NEW ?? 0) + (d.leadsByStatus.CONTACTED ?? 0) + (d.leadsByStatus.QUALIFIED ?? 0) })} href={`${base}/contacts`} />
        <KpiTile tint="#ffe2b8" label={t("dash.tasks")} value={d.tasksDue} hint={<span className={d.overdue ? "font-semibold text-rose-700" : ""}>{t("dash.overdue", { n: d.overdue })}</span>} href={d.overdue > 0 ? `${base}/tasks?bucket=overdue` : `${base}/tasks`} />
      </div>

      {Object.keys(d.specific).length > 0 && (
        <div className="mt-3.5 grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          {Object.entries(d.specific).map(([k, v]) => (
            <KpiTile key={k} tint="#e5e1ff" label={fieldLabel(lang, k)} value={typeof v === "number" && v > 9999 ? compact(v) : v} />
          ))}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-3.5 xl:grid-cols-2">
        <BarPanel
          title={t("dash.byStage")}
          empty={t("dash.noDeals")}
          rows={d.byStage.map((s) => ({ key: s.stage, label: s.stage, value: s.value, display: `${money(s.value)} · ${s.count}`, href: `${base}/pipeline` }))}
        />
        <BarPanel
          title={t("dash.leadsByStatus")}
          empty={t("dash.noLeads")}
          rows={Object.entries(d.leadsByStatus).map(([k, n]) => ({ key: k, label: statusLabel(lang, k), value: Number(n), display: String(n), href: filterHref(`${base}/leads`, "status", k) }))}
        />
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-3.5 xl:grid-cols-3">
        <section className="panel p-5 xl:col-span-2">
          <h3 className="mb-3 text-[17px] font-bold text-white">{t("dash.pr")}</h3>
          <div className="flex flex-wrap gap-4 text-sm">
            {Object.entries(d.prCampaigns).map(([k, v]) => (
              <span key={k} className="flex items-center gap-2"><StatusBadge value={k} /> <span className="font-mono">{v}</span></span>
            ))}
            <span className="text-slate-400">· {t("dash.coverage", { items: d.coverage.items, reach: compact(d.coverage.reach), ave: compact(d.coverage.adValue) })}</span>
          </div>
        </section>
        <section className="panel p-5">
          <h3 className="mb-3 text-[17px] font-bold text-white">{t("dash.upcoming")}</h3>
          <TasksBoard
            mode="company"
            company={ctx.company.slug}
            selfId={ctx.actor.id}
            canCreate={taskPerms.create}
            canUpdate={taskPerms.update}
            canViewContracts={ctx.canViewContracts}
            compact
          />
        </section>
      </div>
    </>
  );
}
