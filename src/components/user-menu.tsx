"use client";
import Link from "next/link";
import { useState } from "react";

export function UserMenu({ name, email, isFounder }: { name: string; email: string; isFounder: boolean }) {
  const [open, setOpen] = useState(false);
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }
  return (
    <div className="relative">
      <button className="flex items-center gap-2 rounded-md border border-ink-600 px-2.5 py-1 text-xs text-slate-300 hover:border-accent/60" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/15 font-mono text-[10px] text-accent">{name.slice(0, 2).toUpperCase()}</span>
        <span className="hidden sm:inline">{name}</span>
        {isFounder && <span className="rounded bg-amber-400/15 px-1 font-mono text-[9px] text-amber-300">FOUNDER</span>}
      </button>
      {open && (
        <div className="panel absolute right-0 z-40 mt-2 w-56 p-1 text-sm shadow-glow" onMouseLeave={() => setOpen(false)}>
          <div className="px-3 py-2 text-xs text-slate-400">{email}</div>
          <Link className="block rounded px-3 py-1.5 hover:bg-ink-700" href="/reset-password">Change password</Link>
          <button className="block w-full rounded px-3 py-1.5 text-left text-rose-300 hover:bg-ink-700" onClick={logout}>Sign out</button>
        </div>
      )}
    </div>
  );
}
