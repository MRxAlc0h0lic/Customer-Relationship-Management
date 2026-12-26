"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/components/company-nav";
import { usePrefs } from "@/components/prefs";
import { Wordmark, type TopBarCompany } from "@/components/top-bar";
import { Sidebar, type ShellUser } from "./sidebar";

/**
 * The Plan B app frame: one rounded glass shell with a sidebar, the page, and (on wide screens, on
 * `feedPath` only when given) an activity column. Below `lg` the sidebar is a slide-in drawer.
 */
export function AppShell({
  user,
  companies,
  current,
  brand,
  nav,
  feed,
  feedPath,
  children,
}: {
  user: ShellUser;
  companies: TopBarCompany[];
  current?: string;
  brand?: ReactNode;
  nav: NavItem[];
  feed?: ReactNode;
  /** Show `feed` only on this exact path (e.g. the company dashboard). */
  feedPath?: string;
  children: ReactNode;
}) {
  const { t } = usePrefs();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const showFeed = Boolean(feed) && (!feedPath || pathname === feedPath);

  useEffect(() => setOpen(false), [pathname]);
  // Phone drawer focus: move focus in on open, give it back to the Menu button on close.
  useEffect(() => {
    if (open) closeRef.current?.focus();
    else if (wasOpen.current) menuRef.current?.focus();
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [open]);

  // Company workspace accent: a thin company-colour edge on the shell (none on personal / tower pages).
  const wsColor = companies.find((c) => c.slug === current)?.color;
  return (
    <div
      className={`glass mx-auto my-0 min-h-screen max-w-[1500px] lg:my-[clamp(10px,2.5vw,32px)] lg:min-h-[calc(100vh-2*clamp(10px,2.5vw,32px))] lg:rounded-shell ${wsColor ? "shell-accent" : ""}`}
      style={{ ["--ws" as string]: wsColor, ["--company-accent" as string]: wsColor }}
    >
      {/* Phone / tablet header */}
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3 lg:hidden">
        <button ref={menuRef} type="button" className="icon-btn" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="app-sidebar" aria-label={t("shell.menu")} title={t("shell.menu")}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <Wordmark full />
      </div>

      <div className={`grid lg:grid-cols-[250px_minmax(0,1fr)] ${showFeed ? "xl:grid-cols-[250px_minmax(0,1fr)_330px]" : ""}`}>
        {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
        <aside
          id="app-sidebar"
          className={`fixed inset-y-0 start-0 z-50 w-[280px] overflow-y-auto border-e border-white/10 bg-[#0a0f1a] transition-transform duration-200 lg:static lg:z-auto lg:w-auto lg:translate-x-0 lg:overflow-visible lg:bg-[rgba(10,15,26,.55)] lg:transition-none ${
            open ? "translate-x-0" : "max-lg:invisible max-lg:-translate-x-full max-lg:rtl:translate-x-full"
          } light-sidebar lg:rounded-s-shell`}
        >
          <div className="flex justify-end p-2 pb-0 lg:hidden">
            <button ref={closeRef} type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label={t("shell.close")} title={t("shell.close")}>
              ✕
            </button>
          </div>
          <div className="lg:sticky lg:top-0 lg:h-[calc(100vh-2*clamp(10px,2.5vw,32px))] lg:overflow-y-auto">
            <Sidebar user={user} companies={companies} current={current} brand={brand} nav={nav} />
          </div>
        </aside>
        {/* While the phone drawer is open, the page behind it is inert (no Tab, no clicks, hidden from AT). */}
        <main className="min-w-0 px-[clamp(14px,2.4vw,34px)] py-7" inert={open ? true : undefined}>{children}</main>
        {showFeed && <aside className="hidden min-w-0 border-s border-white/10 p-5 xl:block">{feed}</aside>}
      </div>
    </div>
  );
}
