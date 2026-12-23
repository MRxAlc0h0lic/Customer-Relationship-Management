"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function CompanyNav({ items, compact }: { items: { href: string; label: string; section?: string }[]; compact?: boolean }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || (href.split("/").length > 3 && pathname.startsWith(href + "/"));
  if (compact) {
    return (
      <div className="flex gap-1 overflow-x-auto pb-1">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs ${isActive(i.href) ? "bg-accent/15 text-accent" : "text-slate-400"}`}>{i.label}</Link>
        ))}
      </div>
    );
  }
  return (
    <nav className="space-y-0.5 text-sm">
      {items.map((i) => (
        <div key={i.href}>
          {i.section && <div className="kicker mb-1 mt-4 px-3 !text-slate-500">{i.section}</div>}
          <Link
            href={i.href}
            className={`block rounded-md px-3 py-1.5 transition ${isActive(i.href) ? "bg-accent/10 text-accent shadow-[inset_2px_0_0_rgb(var(--c-accent))] rtl:shadow-[inset_-2px_0_0_rgb(var(--c-accent))]" : "text-slate-400 hover:bg-ink-800 hover:text-slate-100"}`}
          >
            {i.label}
          </Link>
        </div>
      ))}
    </nav>
  );
}
