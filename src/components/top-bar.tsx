"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
}

/**
 * One minimal header for every screen: context (where you are + a short pill) on the start side,
 * compact controls (AR/EN, Dark/Light, Founder Tower, account) on the end side.
 */
export function TopBar({
  user,
  companies = [],
  context,
}: {
  user: { name: string; email: string; isFounder: boolean } | null;
  companies?: TopBarCompany[];
  /** Fixed context for pages outside a workspace (e.g. a company's sign-in page). */
  context?: { title: string; pill: string; color?: string };
}) {
  const { lang, t } = usePrefs();
  const pathname = usePathname();
  const slug = /^\/c\/([^/]+)/.exec(pathname)?.[1];
  const active = companies.find((c) => c.slug === slug);
  const ctx =
    context ??
    (active
      ? { title: active.name, pill: roleLabel(lang, active.role, ROLE_LABELS[active.role]), color: active.color }
      : pathname.startsWith("/control-tower")
        ? { title: t("tower.title"), pill: t("ctx.tower"), color: undefined }
        : { title: t("brand"), pill: t("ctx.launcher"), color: undefined });

  return (
    <header className="sticky top-0 z-30 border-b border-ink-600/70 bg-ink-950/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-3 px-4">
        <Link href="/" className="flex shrink-0 items-center" aria-label={t("nav.launcher")} title={t("nav.launcher")}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/50 font-mono text-xs text-accent shadow-glow">CT</span>
        </Link>
        <div className="flex min-w-0 items-center gap-2">
          {ctx.color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: ctx.color, boxShadow: `0 0 10px ${ctx.color}` }} />}
          <span className="truncate text-sm font-semibold text-white" dir="auto">{ctx.title}</span>
          <span className="hidden shrink-0 rounded-full border border-ink-600 bg-ink-800/70 px-2 py-0.5 text-[11px] text-slate-400 sm:inline">{ctx.pill}</span>
        </div>
        {user && companies.length > 0 && (
          <WorkspaceSwitcher companies={companies.filter((c) => !c.suspended)} isFounder={user.isFounder} current={slug ?? (pathname.startsWith("/control-tower") ? "__tower" : "")} />
        )}
        <div className="ms-auto flex items-center gap-2">
          <PrefControls />
          {user?.isFounder && (
            <Link href="/control-tower" className="hidden h-8 items-center rounded-full border border-amber-400/40 px-3 text-xs text-amber-300 hover:bg-amber-400/10 md:inline-flex">
              {t("nav.tower")}
            </Link>
          )}
          {user ? (
            <UserMenu name={user.name} email={user.email} isFounder={user.isFounder} />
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
