"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function CompanyNav({ items, compact }: { items: { href: string; label: string; section?: string; icon?: string }[]; compact?: boolean }) {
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
          {i.section && <div className="nav-group">{i.section}</div>}
          <Link href={i.href} className="nav-item" aria-current={isActive(i.href) ? "page" : undefined}>
            {i.icon && <span className="nav-icon" aria-hidden>{i.icon}</span>}
            <span className="truncate">{i.label}</span>
          </Link>
        </div>
      ))}
    </nav>
  );
}
