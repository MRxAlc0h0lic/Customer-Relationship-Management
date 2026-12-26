"use client";
import { useRouter } from "next/navigation";
import { usePrefs } from "./prefs";

/** Compact jump menu between the launcher, the Founder Control Tower and the workspaces you can open. */
export function WorkspaceSwitcher({ companies, isFounder, current, block = false }: { companies: { slug: string; name: string }[]; isFounder: boolean; current: string; block?: boolean }) {
  const router = useRouter();
  const { t } = usePrefs();
  return (
    <select
      className={block ? "input text-sm" : "input hidden !h-8 !min-h-0 !w-auto !rounded-full !py-0 text-xs md:block"}
      value={current}
      onChange={(e) => router.push(e.target.value === "" ? "/" : e.target.value === "__tower" ? "/control-tower" : `/c/${e.target.value}`)}
      aria-label={t("nav.switchWorkspace")}
      title={t("nav.switchWorkspace")}
    >
      <option value="">⇄ {t("nav.launcherOption")}</option>
      {isFounder && <option value="__tower">{t("nav.towerOption")}</option>}
      {companies.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
    </select>
  );
}
