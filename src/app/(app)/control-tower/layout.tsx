import { notFound } from "next/navigation";
import { pageActor } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { CompanyNav } from "@/components/company-nav";

export default async function TowerLayout({ children }: { children: React.ReactNode }) {
  const actor = await pageActor();
  if (!actor.isFounder) notFound();
  const { t } = await getPrefs();
  const items = [
    { href: "/control-tower", label: t("tower.overview"), section: t("tower.founder") },
    { href: "/control-tower/companies", label: t("tower.companies") },
    { href: "/control-tower/users", label: t("tower.users") },
    { href: "/control-tower/allowlist", label: t("tower.allowlist") },
    { href: "/control-tower/contracts", label: t("tower.contracts") },
    { href: "/control-tower/frozen", label: t("tower.frozen") },
    { href: "/control-tower/audit", label: t("tower.audit"), section: t("tower.monitoring") },
    { href: "/control-tower/access", label: t("tower.access") },
    { href: "/control-tower/attendance", label: t("att.monitorNav") },
  ];
  return (
    <div className="mx-auto flex max-w-[1500px] gap-6 px-4 py-6">
      <aside className="hidden w-56 shrink-0 lg:block">
        <div className="sticky top-20 space-y-4">
          <div className="panel border-amber-300/30 p-4">
            <div className="kicker !text-amber-300">{t("tower.founder")}</div>
            <div className="mt-1 font-semibold text-white">{t("tower.title")}</div>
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
