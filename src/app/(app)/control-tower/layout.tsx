import { notFound } from "next/navigation";
import { pageActor } from "@/server/http";
import { CompanyNav } from "@/components/company-nav";

export default async function TowerLayout({ children }: { children: React.ReactNode }) {
  const actor = await pageActor();
  if (!actor.isFounder) notFound();
  const items = [
    { href: "/control-tower", label: "Overview", section: "Founder" },
    { href: "/control-tower/companies", label: "Company profiles" },
    { href: "/control-tower/users", label: "Users & permissions" },
    { href: "/control-tower/allowlist", label: "Access list (all)" },
    { href: "/control-tower/contracts", label: "All contracts" },
    { href: "/control-tower/frozen", label: "Frozen workflows" },
    { href: "/control-tower/audit", label: "Audit trail", section: "Monitoring" },
    { href: "/control-tower/access", label: "Logins & access" },
  ];
  return (
    <div className="mx-auto flex max-w-[1500px] gap-6 px-4 py-6">
      <aside className="hidden w-56 shrink-0 lg:block">
        <div className="sticky top-20 space-y-4">
          <div className="panel border-amber-300/30 p-4">
            <div className="kicker !text-amber-300">founder_admin</div>
            <div className="mt-1 font-semibold text-white">Control Tower</div>
            <div className="text-xs text-slate-400">{actor.name}</div>
          </div>
          <CompanyNav items={items} />
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="mb-4 lg:hidden"><CompanyNav items={items} compact /></div>
        {children}
      </main>
    </div>
  );
}
