"use client";
import Link from "next/link";
import { useState } from "react";
import { usePrefs } from "./prefs";
import { withBase } from "@/lib/base-path";

export function UserMenu({ name, email, isFounder, up = false }: { name: string; email: string; isFounder: boolean; up?: boolean }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = withBase("/");
  }
  return (
    <div className="relative">
      <button
        className="flex h-8 items-center gap-2 rounded-full border border-ink-600 ps-1 pe-2.5 text-xs text-slate-300 hover:border-accent/60"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/15 font-mono text-[10px] text-accent">{name.slice(0, 2).toUpperCase()}</span>
        <span className={`${up ? "inline max-w-[110px]" : "hidden max-w-[140px] lg:inline"} truncate`}>{name}</span>
        {isFounder && <span className="rounded bg-amber-400/15 px-1 text-[9px] text-amber-300">{t("role.founderBadge")}</span>}
      </button>
      {open && (
        <div className={`glass-solid absolute z-40 w-60 rounded-xl p-1 text-sm shadow-glow ${up ? "bottom-full start-0 mb-2" : "end-0 mt-2"}`} role="menu" onMouseLeave={() => setOpen(false)}>
          <div className="truncate px-3 py-2 text-xs text-slate-400">{email}</div>
          <Link className="block rounded px-3 py-1.5 hover:bg-ink-700" href="/reset-password" role="menuitem">{t("nav.changePassword")}</Link>
          <button className="block w-full rounded px-3 py-1.5 text-start text-rose-300 hover:bg-ink-700" onClick={logout} role="menuitem">{t("nav.signOut")}</button>
        </div>
      )}
    </div>
  );
}
