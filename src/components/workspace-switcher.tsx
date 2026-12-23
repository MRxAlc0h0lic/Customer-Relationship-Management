"use client";
import { usePathname, useRouter } from "next/navigation";

export function WorkspaceSwitcher({ companies, isFounder }: { companies: { slug: string; name: string; color: string }[]; isFounder: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const current = /^\/c\/([^/]+)/.exec(pathname)?.[1] ?? (pathname.startsWith("/control-tower") ? "__tower" : "");
  const active = companies.find((c) => c.slug === current);
  return (
    <div className="flex items-center gap-2">
      {active && <span className="h-2 w-2 rounded-full" style={{ background: active.color, boxShadow: `0 0 10px ${active.color}` }} />}
      <select
        className="input !w-auto !py-1 text-xs"
        value={current}
        onChange={(e) => router.push(e.target.value === "" ? "/" : e.target.value === "__tower" ? "/control-tower" : `/c/${e.target.value}`)}
        aria-label="Switch workspace"
      >
        <option value="">Company launcher — all workspaces</option>
        {isFounder && <option value="__tower">Founder Control Tower</option>}
        {companies.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
    </div>
  );
}
