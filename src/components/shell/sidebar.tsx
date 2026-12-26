"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { CompanyNav, type NavItem } from "@/components/company-nav";
import { PrefControls, usePrefs } from "@/components/prefs";
import { Notifications, QuickCreate, Search, Wordmark, type TopBarCompany } from "@/components/top-bar";
import { UserMenu } from "@/components/user-menu";
import { WorkspaceSwitcher } from "@/components/workspace-switcher";

export interface ShellUser {
  name: string;
  nameAr?: string | null;
  email: string;
  isFounder: boolean;
}

/**
 * Plan B sidebar: brand, workspace identity, switcher, search and quick actions on top; the module
 * nav in the middle; language/theme and the account menu pinned to the bottom.
 */
export function Sidebar({ user, companies, current, brand, nav }: { user: ShellUser; companies: TopBarCompany[]; current?: string; brand?: ReactNode; nav: NavItem[] }) {
  const { lang, t } = usePrefs();
  const pathname = usePathname();
  const active = current ? companies.find((c) => c.slug === current && !c.suspended) : undefined;
  const inTower = pathname.startsWith("/control-tower");
  const isAdminHere = active && (active.role === "FOUNDER_ADMIN" || active.role === "COMPANY_ADMIN");
  const auditHref = isAdminHere ? `/c/${active!.slug}/audit` : user.isFounder ? "/control-tower/audit" : null;
  return (
    <div className="flex min-h-full flex-col gap-4 p-4">
      <Wordmark full color={active?.color} />
      {brand}
      {companies.length > 0 && (
        <WorkspaceSwitcher block companies={companies.filter((c) => !c.suspended)} isFounder={user.isFounder} current={current ?? (inTower ? "__tower" : "")} />
      )}
      {active && <Search slug={active.slug} block />}
      <div className="flex items-center gap-2">
        {active && <QuickCreate company={active} />}
        <Notifications auditHref={auditHref} />
        {user.isFounder && !inTower && (
          <Link href="/control-tower" className="ms-auto inline-flex h-8 items-center rounded-full border border-amber-400/40 px-3 text-xs text-amber-300 hover:bg-amber-400/10">
            {t("nav.tower")}
          </Link>
        )}
      </div>
      <nav aria-label={t("shell.nav")}>
        <CompanyNav items={nav} />
      </nav>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <UserMenu up name={lang === "ar" && user.nameAr ? user.nameAr : user.name} email={user.email} isFounder={user.isFounder} />
        <PrefControls />
      </div>
    </div>
  );
}
