import { notFound } from "next/navigation";
import { getPrefs } from "@/server/prefs";
import { shellData } from "@/server/shell";
import { AppShell } from "@/components/shell/app-shell";

export default async function TowerLayout({ children }: { children: React.ReactNode }) {
  const shell = await shellData();
  if (!shell.actor.isFounder) notFound();
  const { t } = await getPrefs();
  const items = [
    { href: "/control-tower", label: t("tower.overview"), section: t("tower.founder"), icon: "◱" },
    { href: "/control-tower/attendance", label: t("att.monitorNav"), icon: "☝" },
    { href: "/control-tower/companies", label: t("tower.companies"), icon: "▣" },
    { href: "/control-tower/users", label: t("tower.users"), icon: "◉" },
    { href: "/control-tower/allowlist", label: t("tower.allowlist"), icon: "✓" },
    { href: "/control-tower/contracts", label: t("tower.contracts"), icon: "§" },
    { href: "/control-tower/frozen", label: t("tower.frozen"), icon: "❄" },
    { href: "/control-tower/audit", label: t("tower.audit"), section: t("tower.monitoring"), icon: "⌚" },
    { href: "/control-tower/access", label: t("tower.access"), icon: "⚿" },
  ];
  const brand = (
    <div className="rounded-box border border-amber-300/30 bg-amber-300/[0.06] p-3">
      <div className="kicker !text-amber-300">{t("tower.founder")}</div>
      <div className="mt-1 font-semibold text-white">{t("tower.title")}</div>
      <div className="text-xs text-slate-400">{shell.actor.name}</div>
    </div>
  );
  return (
    <AppShell user={shell.user} companies={shell.companies} brand={brand} nav={items}>
      {children}
    </AppShell>
  );
}
