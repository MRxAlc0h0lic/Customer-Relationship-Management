"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { roleLabel } from "@/lib/i18n";
import { ROLE_LABELS, type EffectiveRole } from "@/lib/rbac";
import { PrefControls, usePrefs } from "./prefs";
import { UserMenu } from "./user-menu";
import { WorkspaceSwitcher } from "./workspace-switcher";

export interface TopBarCompany {
  slug: string;
  name: string;
  color: string;
  role: EffectiveRole;
  suspended: boolean;
  /** May create CRM records / tasks here (drives the quick-create menu). */
  canCreateCrm?: boolean;
  canCreateTasks?: boolean;
  hasAccounts?: boolean;
}

/** Brand mark + "Control Tower CRM" wordmark (`full` always shows the name; `color` tints the mark). */
export function Wordmark({ compact = false, full = false, color }: { compact?: boolean; full?: boolean; color?: string }) {
  const { t } = usePrefs();
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2" aria-label={t("brand")} title={t("brand")}>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-fg shadow-glow" style={color ? { background: color } : undefined} aria-hidden>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v18M5 8l7-5 7 5M7 21h10" />
        </svg>
      </span>
      {!compact && <span className={`${full ? "inline" : "hidden lg:inline"} whitespace-nowrap text-[15px] font-bold tracking-tight text-white`}>{t("brand")}</span>}
    </Link>
  );
}

export function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [open, close]);
  return ref;
}

export function QuickCreate({ company }: { company: TopBarCompany }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const base = `/c/${company.slug}`;
  const items = [
    company.canCreateCrm && { href: `${base}/leads?new=1`, label: t("qc.lead") },
    company.canCreateCrm && { href: `${base}/contacts?new=1`, label: t("qc.contact") },
    company.canCreateCrm && company.hasAccounts && { href: `${base}/m/accounts?new=1`, label: t("qc.account") },
    company.canCreateCrm && { href: `${base}/pipeline?view=table&new=1`, label: t("qc.deal") },
    company.canCreateTasks && { href: `${base}/tasks?new=1`, label: t("qc.task") },
  ].filter(Boolean) as { href: string; label: string }[];
  if (!items.length) return null;
  return (
    <div className="relative" ref={ref}>
      <button className="icon-btn !border-transparent !bg-accent !text-accent-fg hover:!bg-accent-soft" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" title={t("qc.title")} aria-label={t("qc.title")}>
        <span className="text-lg leading-none">+</span>
      </button>
      {open && (
        <div className="menu end-0" role="menu">
          <div className="px-3 pb-1 pt-2 text-[11px] text-slate-500">{t("qc.title")}</div>
          {items.map((i) => (
            <Link key={i.href} href={i.href} className="menu-item" role="menuitem" onClick={() => setOpen(false)}>{i.label}</Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function Notifications({ auditHref }: { auditHref: string | null }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<{ overdue: number; today: number } | null>(null);
  const ref = useOutside(open, () => setOpen(false));
  const pathname = usePathname();
  useEffect(() => {
    const load = () =>
      fetch(`/api/me/tasks?bucket=overdue&limit=0&tz=${new Date().getTimezoneOffset()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setCounts({ overdue: d.counts.overdue, today: d.counts.today }))
        .catch(() => undefined);
    void load();
    const h = setInterval(load, 60_000);
    return () => clearInterval(h);
  }, [pathname]);
  const n = counts ? counts.overdue + counts.today : 0;
  return (
    <div className="relative" ref={ref}>
      <button className="icon-btn relative" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label={t("notif.title")} title={t("notif.title")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {n > 0 && <span className={`absolute -end-1 -top-1 min-w-[18px] rounded-full px-1 text-center text-[10px] font-semibold leading-[18px] text-white ${counts?.overdue ? "bg-rose-500" : "bg-accent"}`}>{n > 99 ? "99+" : n}</span>}
      </button>
      {open && (
        <div className="menu end-0 w-64" role="menu">
          <div className="px-3 pb-1 pt-2 text-[11px] text-slate-500">{t("notif.title")}</div>
          <Link href="/tasks?bucket=overdue" className="menu-item flex justify-between" role="menuitem" onClick={() => setOpen(false)}>
            <span>{t("task.overdue")}</span>
            <span className={counts?.overdue ? "font-semibold text-rose-300" : "text-slate-500"}>{counts?.overdue ?? "·"}</span>
          </Link>
          <Link href="/tasks?bucket=today" className="menu-item flex justify-between" role="menuitem" onClick={() => setOpen(false)}>
            <span>{t("task.dueToday")}</span>
            <span className="text-slate-400">{counts?.today ?? "·"}</span>
          </Link>
          <Link href="/tasks" className="menu-item" role="menuitem" onClick={() => setOpen(false)}>{t("task.myTasks")}</Link>
          <Link href="/attendance" className="menu-item" role="menuitem" onClick={() => setOpen(false)}>☝ {t("att.globalTitle")}</Link>
          {auditHref && (
            <Link href={auditHref} className="menu-item border-t border-ink-700" role="menuitem" onClick={() => setOpen(false)}>{t("notif.audit")}</Link>
          )}
        </div>
      )}
    </div>
  );
}

export function Search({ slug, block = false }: { slug: string; block?: boolean }) {
  const { t } = usePrefs();
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      className={block ? "relative min-w-0" : "relative hidden min-w-0 max-w-sm flex-1 md:block"}
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim().length >= 2) router.push(`/c/${slug}/search?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input className={block ? "input !ps-9" : "input !h-8 !min-h-0 !rounded-full !py-0 !ps-9 text-sm"} placeholder={t("search.placeholder")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search.title")} />
    </form>
  );
}

/**
 * The compact utility bar on every screen. Start side: brand, current context and workspace
 * switcher. Middle: search (inside a workspace). End side: quick-create, notifications, AR/EN,
 * Dark/Light, Founder Tower and the account menu.
 */
export function TopBar({
  user,
  companies = [],
  context,
}: {
  user: { name: string; nameAr?: string | null; email: string; isFounder: boolean } | null;
  companies?: TopBarCompany[];
  /** Fixed context for pages outside a workspace (e.g. a company's sign-in page). */
  context?: { title: string; pill: string; color?: string };
}) {
  const { lang, t } = usePrefs();
  const pathname = usePathname();
  const slug = /^\/c\/([^/]+)/.exec(pathname)?.[1];
  const active = companies.find((c) => c.slug === slug);
  const inTower = pathname.startsWith("/control-tower");
  const ctx =
    context ??
    (active
      ? { title: active.name, pill: roleLabel(lang, active.role, ROLE_LABELS[active.role]), color: active.color }
      : inTower
        ? { title: t("tower.title"), pill: t("ctx.tower"), color: undefined }
        : pathname.startsWith("/tasks")
          ? { title: t("task.myTasks"), pill: t("task.allWorkspaces"), color: undefined }
          : pathname.startsWith("/attendance")
            ? { title: t("att.globalTitle"), pill: t("task.allWorkspaces"), color: undefined }
          : { title: t("ctx.launcher"), pill: t("launcher.pill"), color: undefined });
  const isAdminHere = active && (active.role === "FOUNDER_ADMIN" || active.role === "COMPANY_ADMIN");
  const auditHref = isAdminHere ? `/c/${active!.slug}/audit` : user?.isFounder ? "/control-tower/audit" : null;

  return (
    <header className="topbar sticky top-0 z-30">
      <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-3 px-4">
        <Wordmark />
        <span className="hidden h-5 w-px bg-ink-600 lg:block" aria-hidden />
        <div className="flex min-w-0 items-center gap-2">
          {ctx.color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: ctx.color }} />}
          <span className="truncate text-sm font-medium text-slate-200" dir="auto">{ctx.title}</span>
          <span className="hidden shrink-0 rounded-full border border-ink-600 px-2 py-0.5 text-[11px] text-slate-400 sm:inline">{ctx.pill}</span>
        </div>
        {user && companies.length > 0 && (
          <WorkspaceSwitcher companies={companies.filter((c) => !c.suspended)} isFounder={user.isFounder} current={slug ?? (inTower ? "__tower" : "")} />
        )}
        {active && !active.suspended ? <Search slug={active.slug} /> : <div className="flex-1" />}
        <div className="ms-auto flex items-center gap-2">
          {active && !active.suspended && <QuickCreate company={active} />}
          {user && <Notifications auditHref={auditHref} />}
          <PrefControls />
          {user?.isFounder && (
            <Link href="/control-tower" className="hidden h-8 items-center rounded-full border border-amber-400/40 px-3 text-xs text-amber-300 hover:bg-amber-400/10 xl:inline-flex">
              {t("nav.tower")}
            </Link>
          )}
          {user ? (
            <UserMenu name={lang === "ar" && user.nameAr ? user.nameAr : user.name} email={user.email} isFounder={user.isFounder} />
          ) : (
            <Link href="/login" className="inline-flex h-8 items-center rounded-full border border-ink-600 px-3 text-xs text-slate-300 hover:border-accent/60 hover:text-white">
              {t("nav.signIn")}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
