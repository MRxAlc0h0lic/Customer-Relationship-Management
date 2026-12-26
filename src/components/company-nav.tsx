"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; section?: string; icon?: string; count?: number };

/** Sidebar module list: grouped items with a rounded icon tile, a label and an optional count pill. */
export function CompanyNav({ items, compact }: { items: NavItem[]; /** Legacy strip for the static preview only (removed in its own update). */ compact?: boolean }) {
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
    <div className="space-y-0.5 text-sm">
      {items.map((i) => (
        <div key={i.href}>
          {i.section && <div className="nav-group">{i.section}</div>}
          <Link href={i.href} className="nav-item" aria-current={isActive(i.href) ? "page" : undefined}>
            <span className="nav-icon" aria-hidden>{i.icon ?? "•"}</span>
            <span className="truncate">{i.label}</span>
            {typeof i.count === "number" && <span className="nav-count">{i.count}</span>}
          </Link>
        </div>
      ))}
    </div>
  );
}
