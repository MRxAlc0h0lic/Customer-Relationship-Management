import { getPrefs } from "@/server/prefs";
import { shellData } from "@/server/shell";
import { AppShell } from "./app-shell";

/** Shell for pages outside a single workspace: My tasks, Attendance and the signed-in launcher. */
export async function PersonalShell({ children }: { children: React.ReactNode }) {
  const shell = await shellData();
  const { t } = await getPrefs();
  const nav = [
    { href: "/", label: t("nav.launcher"), icon: "◱" },
    { href: "/tasks", label: t("task.myTasks"), icon: "☑" },
    { href: "/attendance", label: t("att.globalTitle"), icon: "☝" },
    ...(shell.user.isFounder ? [{ href: "/control-tower", label: t("nav.tower"), icon: "★" }] : []),
  ];
  return (
    <AppShell user={shell.user} companies={shell.companies} nav={nav}>
      {children}
    </AppShell>
  );
}
