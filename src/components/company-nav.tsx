"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; section?: string; icon?: string; count?: number };

/** Sidebar module list: grouped items with a rounded icon tile, a label and an optional count pill. */
export function CompanyNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || (href.split("/").length > 3 && pathname.startsWith(href + "/"));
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
