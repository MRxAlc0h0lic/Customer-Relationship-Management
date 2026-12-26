"use client";
// Client-rendered page bodies for the static GitHub Pages preview (STATIC_EXPORT=true only). They
// mirror the server pages' markup and reuse the real client components, which talk to the in-browser
// demo API installed by ./install. The normal build never imports this file.
import "./install";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { COMPANY_META, LIFECYCLE_LABELS, SCALE_LABELS, SEGMENT_LABELS, type CompanyKind } from "@/lib/companies";
import { lifecycleLabel, roleLabel, scaleLabel, segmentLabel, taglineFor, type Lang, type Theme } from "@/lib/i18n";
import { RESOURCES } from "@/lib/resources";
import { ROLE_LABELS } from "@/lib/rbac";
import { compact, date, money } from "@/lib/format";
import { PrefsProvider, usePrefs } from "@/components/prefs";
import { Badge, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { TopBar, type TopBarCompany } from "@/components/top-bar";
import { CompanyNav } from "@/components/company-nav";
import { TowerOverview } from "@/components/tower-overview";
import { AttendanceTowerCard, FounderAttendance } from "@/components/founder-attendance";
import { AttendancePanel } from "@/components/attendance-panel";
import { TasksBoard } from "@/components/tasks-board";
import { ResourceTable } from "@/components/resource-table";
import { AuditViewer } from "@/components/audit-viewer";
import { loadDemo, resetDemo } from "./store";
import { handleDemo } from "./api";
import { DEMO_NOTICE } from "./install";
import type { DemoCompany } from "./data";

const FOUNDER_PERMS = { create: true, update: true, delete: true, approve: true, isFounder: true, isAdmin: true, export: true };

// ───────────── shell ─────────────

/** Renders only in the browser (the demo data lives in localStorage), with prefs restored first. */
export function DemoRoot({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<{ lang: Lang; theme: Theme } | null>(null);
  useEffect(() => {
    const html = document.documentElement;
    setPrefs({ lang: html.lang === "ar" ? "ar" : "en", theme: html.classList.contains("light") ? "light" : "dark" });
  }, []);
  if (!prefs) return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading preview…</div>;
  return (
    <PrefsProvider lang={prefs.lang} theme={prefs.theme}>
      <DemoBanner />
      <Suspense fallback={null}>{children}</Suspense>
    </PrefsProvider>
  );
}

function DemoBanner() {
  const { t } = usePrefs();
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<string>).detail;
      setNotice(d === "notInPreview" ? t("demo.notInPreview") : d);
      window.setTimeout(() => setNotice(null), 4000);
    };
    window.addEventListener(DEMO_NOTICE, on);
    return () => window.removeEventListener(DEMO_NOTICE, on);
  }, [t]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-violet-400/30 bg-violet-500/10 px-3 py-1.5 text-center text-xs text-violet-200" role="note">
        <span>{t("demo.banner")}</span>
        <button
          className="underline decoration-dotted hover:text-white"
          onClick={() => {
            resetDemo();
            window.location.reload();
          }}
        >
          {t("demo.reset")}
        </button>
      </div>
      {notice && (
        <div className="fixed bottom-4 start-1/2 z-50 -translate-x-1/2 rounded-full border border-ink-600 bg-ink-800 px-4 py-2 text-sm text-slate-100 shadow-glow rtl:translate-x-1/2" role="status">
          {notice}
        </div>
      )}
    </>
  );
}

function useDemo() {
  return useMemo(() => loadDemo(), []);
}

function topBarCompanies(): TopBarCompany[] {
  return loadDemo().companies.map((c) => ({ slug: c.slug, name: c.name, color: c.color, role: "FOUNDER_ADMIN", suspended: false, canCreateCrm: false, canCreateTasks: true, hasAccounts: false }));
}

function demoUser() {
  const db = loadDemo();
  const u = db.users.find((x) => x.id === db.meId)!;
  return { name: u.name, nameAr: u.nameAr, email: u.email, isFounder: true };
}

/** Top bar for every signed-in page of the preview (signed in as the founder). */
export function DemoAppFrame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <TopBar user={demoUser()} companies={topBarCompanies()} />
      {children}
    </div>
  );
}

// ───────────── launcher ─────────────

export function DemoLauncher() {
  const { lang, t } = usePrefs();
  const db = useDemo();
  const user = demoUser();
  const arrow = lang === "ar" ? "←" : "→";
  const myTasks = (cid: string) => (db.records.activities ?? []).filter((r) => r.companyId === cid && !r.deletedAt && r.status === "OPEN" && (r.assigneeId === db.meId || (!r.assigneeId && r.createdById === db.meId))).length;
  return (
    <div className="min-h-screen">
      <TopBar user={user} companies={topBarCompanies()} />
      <main className="mx-auto max-w-[1500px] px-4 py-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="kicker">{t("launcher.kicker")}</div>
            <h1 className="mt-1 text-2xl font-semibold text-white">{t("launcher.title")}</h1>
            <p className="mt-2 text-sm text-slate-400">{t("launcher.signedIn", { name: lang === "ar" ? user.nameAr : user.name })}</p>
          </div>
          <div className="pill !h-9" role="group" aria-label={t("launcher.workspaces")}>
            <span className="pill-opt" aria-pressed="true">{t("launcher.workspaces")}</span>
            <Link href="/control-tower" className="pill-opt !text-amber-300">{t("launcher.towerLink")} {arrow}</Link>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {db.companies.map((c, i) => {
            const meta = COMPANY_META[c.kind as CompanyKind];
            const title = c.legalName && c.legalName !== c.name ? c.legalName : c.name;
            return (
              <Link key={c.id} href={`/c/${c.slug}`} className="panel group relative block overflow-hidden p-5 transition hover:border-accent/50 hover:shadow-glow" aria-label={`${t("launcher.enter")}: ${c.name}`}>
                <div className="absolute inset-y-0 start-0 w-1" style={{ background: c.color }} />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-500">0{i + 1}</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    <Badge tone="sky">{roleLabel(lang, "FOUNDER_ADMIN", ROLE_LABELS.FOUNDER_ADMIN)}</Badge>
                    {c.lifecycleStatus === "PRE_LAUNCH" && <Badge tone="violet">{lifecycleLabel(lang, "PRE_LAUNCH", LIFECYCLE_LABELS.PRE_LAUNCH)}</Badge>}
                    {c.operationsPaused && <Badge tone="amber">{t("launcher.opsPaused")}</Badge>}
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color, boxShadow: `0 0 10px ${c.color}` }} />
                  <h2 className="text-lg font-semibold leading-tight text-white" dir="ltr">{title}</h2>
                </div>
                <p className="mt-1.5 text-sm text-slate-400">{taglineFor(lang, c.kind, meta.tagline)}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge>{segmentLabel(lang, c.targetSegment, SEGMENT_LABELS[c.targetSegment as keyof typeof SEGMENT_LABELS])}</Badge>
                  {c.foundedYear && <Badge>{t("launcher.est", { year: c.foundedYear })}</Badge>}
                  {c.scaleTier === "LARGE_DB" && <Badge tone="sky">{scaleLabel(lang, "LARGE_DB", SCALE_LABELS.LARGE_DB)}</Badge>}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-ink-700 pt-3 text-sm">
                  <div><div className="text-[11px] text-slate-500">{t("launcher.openDeals")}</div><div className="font-mono text-white">{c.stats.openDeals}</div></div>
                  <div><div className="text-[11px] text-slate-500">{t("launcher.pipeline")}</div><div className="font-mono text-white">{compact(c.stats.pipelineValue)}</div></div>
                  <div><div className="text-[11px] text-slate-500">{t("launcher.myTasks")}</div><div className="font-mono text-white">{myTasks(c.id)}</div></div>
                </div>
                <div className="btn-ghost mt-4 w-full group-hover:border-accent/60 group-hover:text-white">{`${t("launcher.enter")} ${arrow}`}</div>
              </Link>
            );
          })}
        </div>
      </main>
    </div>
  );
}

// ───────────── Control Tower ─────────────

export function DemoTowerLayout({ children }: { children: ReactNode }) {
  const { lang, t } = usePrefs();
  const u = demoUser();
  const items = [
    { href: "/control-tower", label: t("tower.overview"), section: t("tower.founder") },
    { href: "/control-tower/attendance", label: t("att.monitorNav") },
    { href: "/control-tower/contracts", label: t("tower.contracts") },
    { href: "/control-tower/audit", label: t("tower.audit"), section: t("tower.monitoring") },
  ];
  return (
    <div className="mx-auto flex max-w-[1500px] gap-6 px-4 py-6">
      <aside className="hidden w-56 shrink-0 lg:block">
        <div className="sticky top-20 space-y-4">
          <div className="panel border-amber-300/30 p-4">
            <div className="kicker !text-amber-300">{t("tower.founder")}</div>
            <div className="mt-1 font-semibold text-white">{t("tower.title")}</div>
            <div className="text-xs text-slate-400">{lang === "ar" ? u.nameAr : u.name}</div>
          </div>
          <CompanyNav items={items} />
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="mb-4 lg:hidden"><CompanyNav items={items} compact /></div>
        {children}
      </main>
    </div>
  );
}

export function DemoTowerOverview() {
  const { t } = usePrefs();
  const initial = useMemo(() => handleDemo("GET", new URL("/api/founder/overview", location.origin), undefined).json, []);
  return (
    <>
      <PageHeader kicker={t("ph.kicker.tower")} title={t("ph.tower.t")} subtitle={t("ph.tower.s")} />
      <AttendanceTowerCard />
      <TowerOverview initial={initial as never} />
    </>
  );
}

export function DemoTowerAttendance() {
  const { t } = usePrefs();
  return (
    <>
      <PageHeader kicker={t("tower.founder")} title={t("att.monitor")} subtitle={t("att.monitorSub")} />
      <FounderAttendance today={loadDemo().day} />
    </>
  );
}

export function DemoTowerAudit() {
  const { t } = usePrefs();
  const db = useDemo();
  return (
    <>
      <PageHeader kicker={t("ph.kicker.tower")} title={t("ph.taud.t")} subtitle={t("ph.taud.s")} />
      <AuditViewer endpoint="/api/founder/audit" companies={db.companies.map((c) => ({ id: c.id, name: c.name }))} />
    </>
  );
}

export function DemoAllContracts() {
  const { t } = usePrefs();
  const db = useDemo();
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const soon = Date.now() + 30 * 86_400_000;
  const rows = (db.records.contracts ?? [])
    .filter((c) => !c.deletedAt && (!type || c.type === type) && (!status || c.status === status))
    .sort((a, b) => String(a.renewalDate ?? "").localeCompare(String(b.renewalDate ?? "")));
  const co = (id: string) => db.companies.find((c) => c.id === id)!;
  return (
    <>
      <PageHeader kicker={t("ph.kicker.tower")} title={t("ph.tcon.t")} subtitle={t("ph.tcon.s")} />
      <div className="mb-3 flex gap-2">
        <select value={type} onChange={(e) => setType(e.target.value)} className="input !w-auto" aria-label="Type">
          <option value="">All types</option>
          {["EMPLOYEE", "PARTNER", "VENDOR", "SPONSOR"].map((x) => <option key={x}>{x}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="input !w-auto" aria-label="Status">
          <option value="">All statuses</option>
          {["DRAFT", "ACTIVE", "SUSPENDED", "TERMINATED", "EXPIRED", "RENEWED"].map((x) => <option key={x}>{x}</option>)}
        </select>
      </div>
      <div className="panel overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>Company</th><th>Title</th><th>Type</th><th>Party</th><th>Start</th><th>End</th><th>Renewal</th><th>Value</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const comp = co(c.companyId);
              const due = c.status === "ACTIVE" && [c.endDate, c.renewalDate].some((d) => d && new Date(String(d)).getTime() < soon);
              return (
                <tr key={c.id}>
                  <td>
                    <Link className="flex items-center gap-2 hover:text-accent" href={`/c/${comp.slug}/contracts`}>
                      <span className="h-2 w-2 rounded-full" style={{ background: comp.color }} />
                      {comp.name}
                    </Link>
                  </td>
                  <td dir="auto">{String(c.title)}</td>
                  <td><StatusBadge value={c.type} /></td>
                  <td dir="auto">{String(c.partyName)}</td>
                  <td className="font-mono text-xs">{date(c.startDate)}</td>
                  <td className={`font-mono text-xs ${due ? "text-amber-300" : ""}`}>{date(c.endDate)}</td>
                  <td className={`font-mono text-xs ${due ? "text-amber-300" : ""}`}>{date(c.renewalDate)}</td>
                  <td className="font-mono">{money(c.value, String(c.currency ?? "EGP"))}</td>
                  <td><StatusBadge value={c.status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ───────────── personal pages ─────────────

export function DemoMyAttendance() {
  const { t } = usePrefs();
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-6">
      <PageHeader kicker={t("task.allWorkspaces")} title={t("att.globalTitle")} subtitle={t("att.globalSub")} />
      <AttendancePanel />
    </main>
  );
}

export function DemoMyTasks() {
  const { t } = usePrefs();
  const params = useSearchParams();
  const b = params.get("bucket");
  return (
    <main className="mx-auto max-w-[1100px] px-4 py-6">
      <PageHeader kicker={t("task.allWorkspaces")} title={t("task.myTasks")} subtitle={t("task.myTasksSub")} />
      <TasksBoard mode="mine" selfId={loadDemo().meId} initialBucket={(["overdue", "today", "upcoming", "completed"] as const).find((x) => x === b)} />
    </main>
  );
}

// ───────────── company workspace ─────────────

function useCompany(slug: string): DemoCompany {
  const db = useDemo();
  return db.companies.find((c) => c.slug === slug) ?? db.companies[0];
}

export function DemoCompanyLayout({ slug, children }: { slug: string; children: ReactNode }) {
  const { lang, t } = usePrefs();
  const c = useCompany(slug);
  const base = `/c/${c.slug}`;
  const items = [
    { href: base, label: t("ws.dashboard"), section: t("nav.g.overview"), icon: "◱" },
    { href: `${base}/tasks`, label: t("ws.activities"), section: t("nav.g.work"), icon: "☑" },
    { href: `${base}/attendance`, label: t("att.nav"), icon: "☝" },
    { href: `${base}/pr`, label: t("ws.pr"), icon: "✦" },
    { href: `${base}/contracts`, label: t("ws.contracts"), section: t("ws.administration"), icon: "§" },
  ];
  return (
    <div className="mx-auto flex max-w-[1500px] gap-6 px-4 py-6" style={{ ["--ws" as string]: c.color }}>
      <aside className="hidden w-56 shrink-0 lg:block">
        <div className="sticky top-20 space-y-4">
          <div className="panel p-4">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color, boxShadow: `0 0 12px ${c.color}` }} />
              <span className="font-semibold text-white" dir="ltr">{c.name}</span>
            </div>
            {c.legalName && c.legalName !== c.name && <div className="mt-0.5 text-xs text-slate-400" dir="ltr">{c.legalName}</div>}
            <div className="mt-2 flex flex-wrap gap-1">
              <Badge>{segmentLabel(lang, c.targetSegment, SEGMENT_LABELS[c.targetSegment as keyof typeof SEGMENT_LABELS])}</Badge>
              {c.foundedYear && <Badge>{t("launcher.est", { year: c.foundedYear })}</Badge>}
              {c.scaleTier === "LARGE_DB" && <Badge tone="sky">{scaleLabel(lang, "LARGE_DB", SCALE_LABELS.LARGE_DB)}</Badge>}
              {c.lifecycleStatus === "PRE_LAUNCH" && <Badge tone="violet">{lifecycleLabel(lang, "PRE_LAUNCH", LIFECYCLE_LABELS.PRE_LAUNCH)}</Badge>}
            </div>
            <div className="mt-2 text-[11px] font-medium text-accent">{roleLabel(lang, "FOUNDER_ADMIN", ROLE_LABELS.FOUNDER_ADMIN)}</div>
          </div>
          <CompanyNav items={items} />
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="mb-4 lg:hidden"><CompanyNav items={items} compact /></div>
        {c.lifecycleStatus === "PRE_LAUNCH" && (
          <div className="mb-4 rounded-lg border border-violet-400/40 bg-violet-400/10 px-4 py-3 text-sm text-violet-200" role="status">
            <span className="font-semibold">{t("ws.preLaunch", { name: c.legalName ?? c.name })}</span>
            {c.launchDate ? t("ws.launching", { date: c.launchDate }) : t("ws.upcoming")}. {t("ws.preLaunchHint")}
          </div>
        )}
        {c.operationsPaused && (
          <div className="mb-4 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200" role="status">
            {`${t("ws.pausedCompany", { name: c.name })}${c.pausedReason ? `: ${c.pausedReason}` : "."}`} {t("ws.pausedFounder")}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

export function DemoCompanyDashboard({ slug }: { slug: string }) {
  const { lang, t } = usePrefs();
  const db = useDemo();
  const c = useCompany(slug);
  const tasks = handleDemo("GET", new URL(`/api/c/${c.slug}/tasks?bucket=today&tz=${new Date().getTimezoneOffset()}`, location.origin), undefined).json as { counts: Record<string, number> };
  const prRows = (db.records["pr-campaigns"] ?? []).filter((r) => r.companyId === c.id && !r.deletedAt);
  const prCounts = prRows.reduce<Record<string, number>>((m, r) => ({ ...m, [String(r.status)]: (m[String(r.status)] ?? 0) + 1 }), {});
  const coverage = (db.records["pr-coverage"] ?? []).filter((r) => r.companyId === c.id && !r.deletedAt);
  const maxStage = Math.max(1, ...c.stats.byStage.map((s) => s.value));
  return (
    <>
      <PageHeader kicker={t("dash.kicker")} title={c.legalName && c.legalName !== c.name ? c.legalName : c.name} subtitle={taglineFor(lang, c.kind, c.tagline)} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label={t("dash.pipelineValue")} value={compact(c.stats.pipelineValue)} hint={t("dash.openDeals", { n: c.stats.openDeals })} />
        <Stat label={t("dash.won")} value={compact(c.stats.wonValue)} hint={t("dash.dealsWon", { n: c.stats.wonDeals })} />
        <Stat label={t("dash.contacts")} value={c.stats.contacts} hint={t("dash.activeLeads", { n: c.stats.activeLeads })} />
        <Stat label={t("dash.tasks")} value={tasks.counts.today + tasks.counts.upcoming} hint={<span className={tasks.counts.overdue ? "text-rose-300" : ""}>{t("dash.overdue", { n: tasks.counts.overdue })}</span>} />
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="panel p-5 xl:col-span-2">
          <div className="kicker mb-4">{t("dash.byStage")}</div>
          <div className="space-y-2">
            {c.stats.byStage.map((s) => (
              <div key={s.stage} className="grid grid-cols-[140px_1fr_110px] items-center gap-3 text-sm">
                <span className="truncate text-slate-300">{s.stage}</span>
                <div className="h-2 rounded bg-ink-700"><div className="h-2 rounded bg-accent" style={{ width: `${(s.value / maxStage) * 100}%` }} /></div>
                <span className="text-end font-mono text-xs text-slate-400">{money(s.value)} · {s.count}</span>
              </div>
            ))}
          </div>
          <div className="kicker mb-3 mt-8">{t("dash.pr")}</div>
          <div className="flex flex-wrap gap-4 text-sm">
            {Object.entries(prCounts).map(([k, v]) => (
              <span key={k} className="flex items-center gap-2"><StatusBadge value={k} /> <span className="font-mono">{v}</span></span>
            ))}
            <span className="text-slate-400">· {t("dash.coverage", { items: coverage.length, reach: compact(coverage.reduce((n, r) => n + Number(r.reach ?? 0), 0)), ave: compact(coverage.reduce((n, r) => n + Number(r.adValue ?? 0), 0)) })}</span>
          </div>
        </section>
        <section className="panel p-5">
          <div className="kicker mb-3">{t("dash.upcoming")}</div>
          <TasksBoard mode="company" company={c.slug} selfId={db.meId} canCreate canUpdate canViewContracts compact />
        </section>
      </div>
    </>
  );
}

export function DemoCompanyTasks({ slug }: { slug: string }) {
  const { t } = usePrefs();
  const c = useCompany(slug);
  const params = useSearchParams();
  const b = params.get("bucket");
  return (
    <>
      <PageHeader kicker={c.name} title={t("ph.act.t")} subtitle={t("ph.act.s")} />
      <TasksBoard mode="company" company={c.slug} selfId={loadDemo().meId} canCreate canUpdate canViewContracts initialBucket={(["overdue", "today", "upcoming", "completed"] as const).find((x) => x === b)} />
    </>
  );
}

export function DemoCompanyAttendance({ slug }: { slug: string }) {
  const { t } = usePrefs();
  const c = useCompany(slug);
  return (
    <>
      <PageHeader kicker={c.name} title={t("att.title")} subtitle={t("att.subAdmin")} />
      <AttendancePanel company={c.slug} isAdmin />
    </>
  );
}

function DemoResource({ slug, resourceKey }: { slug: string; resourceKey: string }) {
  const def = RESOURCES[resourceKey];
  const db = useDemo();
  return (
    <ResourceTable
      company={slug}
      resourceKey={def.key}
      endpoint={`/api/c/${slug}/r/${def.key}`}
      fields={def.fields}
      customFields={[]}
      singular={def.singular}
      perms={FOUNDER_PERMS}
      freezable={def.freezable}
      scaleTier="STANDARD"
      selfId={db.meId}
      canViewContracts
      taskPerms={{ create: true, update: true }}
    />
  );
}

const PR_TABS = [
  { key: "pr-campaigns", label: "Campaigns" },
  { key: "pr-media", label: "Media contacts" },
  { key: "pr-pitches", label: "Pitches" },
  { key: "pr-coverage", label: "Coverage" },
  { key: "pr-assets", label: "Press kits & links" },
];

export function DemoCompanyPr({ slug }: { slug: string }) {
  const { t } = usePrefs();
  const c = useCompany(slug);
  const params = useSearchParams();
  const tab = PR_TABS.find((x) => x.key === params.get("tab"))?.key ?? "pr-campaigns";
  return (
    <>
      <PageHeader kicker={`${c.name} · PR`} title={t("ph.pr.t")} subtitle={t("ph.pr.s")} />
      <div className="flex gap-1 border-b border-ink-600">
        {PR_TABS.map((x) => (
          <Link key={x.key} href={`/c/${c.slug}/pr?tab=${x.key}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${x.key === tab ? "border-accent text-white" : "border-transparent text-slate-400 hover:text-slate-200"}`}>
            {x.label}
          </Link>
        ))}
      </div>
      <div className="mt-4">
        <DemoResource key={tab} slug={c.slug} resourceKey={tab} />
      </div>
    </>
  );
}

export function DemoCompanyContracts({ slug }: { slug: string }) {
  const { t } = usePrefs();
  const c = useCompany(slug);
  return (
    <>
      <PageHeader kicker={c.name} title={t("ph.contracts.t")} subtitle={t("ph.contracts.f")} />
      <DemoResource slug={c.slug} resourceKey="contracts" />
    </>
  );
}
