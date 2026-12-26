import { pageCompanyCtx } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { lifecycleLabel, roleLabel, scaleLabel, segmentLabel } from "@/lib/i18n";
import { LIFECYCLE_LABELS } from "@/lib/companies";
import { COMPANY_META, SCALE_LABELS, SEGMENT_LABELS, type CompanyKind } from "@/lib/companies";
import { Badge } from "@/components/ui";
import { RESOURCES } from "@/lib/resources";
import { can, ROLE_LABELS } from "@/lib/rbac";
import { AppShell } from "@/components/shell/app-shell";
import { shellData } from "@/server/shell";
import { companyFeed } from "@/server/services/dashboard";
import { ActivityFeed } from "@/components/dash";
import { BrandLogo } from "@/components/brand-logo";

export default async function CompanyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ company: string }> }) {
  const { company } = await params;
  const ctx = await pageCompanyCtx(company);
  const { lang, t } = await getPrefs();
  const resLabel = (m: string) => (lang === "ar" ? RESOURCES[m].labelAr : RESOURCES[m].label);
  const meta = COMPANY_META[ctx.company.kind as CompanyKind];
  const s = { role: ctx.role, canViewContracts: ctx.canViewContracts };
  const base = `/c/${ctx.company.slug}`;
  const crm = (m: string) => meta.modules.includes(m) && can(s, RESOURCES[m].group, "read");
  const items: { href: string; label: string; section?: string; icon?: string }[] = [
    { href: base, label: t("ws.dashboard"), section: t("nav.g.overview"), icon: "◱" },
    { href: `${base}/leads`, label: t("ws.leads"), section: t("nav.g.sales"), icon: "◎" },
    { href: `${base}/contacts`, label: t("ws.contacts"), icon: "◉" },
    ...(crm("accounts") ? [{ href: `${base}/m/accounts`, label: resLabel("accounts"), icon: "▣" }] : []),
    { href: `${base}/pipeline`, label: t("ws.pipeline"), icon: "◆" },
    { href: `${base}/tasks`, label: t("ws.activities"), section: t("nav.g.work"), icon: "☑" },
    { href: `${base}/attendance`, label: t("att.nav"), icon: "☝" },
    { href: `${base}/pr`, label: t("ws.pr"), icon: "✦" },
    ...meta.modules
      .filter((m) => m !== "accounts" && can(s, RESOURCES[m].group, "read"))
      .map((m, i) => ({ href: `${base}/m/${m}`, label: resLabel(m), section: i === 0 ? meta.name : undefined, icon: "▸" })),
  ];
  const admin: { href: string; label: string; section?: string; icon?: string }[] = [];
  if (can(s, "contracts", "read")) admin.push({ href: `${base}/contracts`, label: t("ws.contracts"), icon: "§" });
  if (ctx.role === "FOUNDER_ADMIN" || ctx.role === "COMPANY_ADMIN") admin.push({ href: `${base}/access`, label: t("ws.access"), icon: "⚿" });
  if (can(s, "settings", "read")) admin.push({ href: `${base}/settings`, label: t("ws.settings"), icon: "⚙" });
  if (can(s, "crm", "import") || can(s, "crm", "export")) admin.push({ href: `${base}/import`, label: t("ws.import"), icon: "⇅" });
  if (ctx.role === "FOUNDER_ADMIN" || ctx.role === "COMPANY_ADMIN") admin.push({ href: `${base}/audit`, label: t("ws.audit"), icon: "⌚" });
  if (admin.length) admin[0].section = t("ws.administration");

  const [shell, feed] = await Promise.all([shellData(), companyFeed(ctx)]);
  const brand = (
          <div className="rounded-box border border-white/10 bg-white/[0.04] p-3">
            <div className="flex items-center gap-2.5">
              <BrandLogo slug={ctx.company.slug} size={40} decorative />
              <span className="font-semibold text-white" dir="ltr" style={{ textShadow: `0 0 18px ${ctx.company.color}66` }}>{ctx.company.name}</span>
            </div>
            {ctx.company.legalName && ctx.company.legalName !== ctx.company.name && <div className="mt-0.5 text-xs text-slate-400" dir="ltr">{ctx.company.legalName}</div>}
            <div className="mt-2 flex flex-wrap gap-1">
              <Badge>{segmentLabel(lang, ctx.company.targetSegment, SEGMENT_LABELS[ctx.company.targetSegment])}</Badge>
              {ctx.company.foundedYear && <Badge>{t("launcher.est", { year: ctx.company.foundedYear })}</Badge>}
              {ctx.company.scaleTier === "LARGE_DB" && <Badge tone="sky">{scaleLabel(lang, "LARGE_DB", SCALE_LABELS.LARGE_DB)}</Badge>}
              {ctx.company.lifecycleStatus === "PRE_LAUNCH" && <Badge tone="violet">{lifecycleLabel(lang, "PRE_LAUNCH", LIFECYCLE_LABELS.PRE_LAUNCH)}</Badge>}
            </div>
            <div className="mt-2 text-[11px] font-medium text-accent">{roleLabel(lang, ctx.role, ROLE_LABELS[ctx.role])}</div>
          </div>
  );
  return (
    <AppShell user={shell.user} companies={shell.companies} current={ctx.company.slug} brand={brand} nav={[...items, ...admin]} feed={<ActivityFeed company={ctx.company.slug} {...feed} />} feedPath={base}>
        {ctx.company.lifecycleStatus === "PRE_LAUNCH" && (
          <div className="mb-4 rounded-lg border border-violet-400/40 bg-violet-400/10 px-4 py-3 text-sm text-violet-200" role="status">
            <span className="font-semibold">{t("ws.preLaunch", { name: ctx.company.legalName ?? ctx.company.name })}</span>
            {ctx.company.launchDate ? t("ws.launching", { date: ctx.company.launchDate.toISOString().slice(0, 10) }) : t("ws.upcoming")}. {t("ws.preLaunchHint")}
            {(lang === "ar" ? ctx.company.scopeAr || ctx.company.scope : ctx.company.scope || ctx.company.scopeAr) && (
              <div className="mt-1 text-xs text-violet-200/80" dir="auto">{lang === "ar" ? ctx.company.scopeAr || ctx.company.scope : ctx.company.scope || ctx.company.scopeAr}</div>
            )}
          </div>
        )}
        {ctx.paused && (
          <div className="mb-4 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200" role="status">
            {ctx.company.operationsPaused ? `${t("ws.pausedCompany", { name: ctx.company.name })}${ctx.company.pausedReason ? `: ${ctx.company.pausedReason}` : "."}` : t("ws.pausedMember")}{" "}
            {ctx.role === "FOUNDER_ADMIN" ? t("ws.pausedFounder") : t("ws.pausedReadOnly")}
          </div>
        )}
        {children}
    </AppShell>
  );
}
