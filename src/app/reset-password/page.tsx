import { pageActor } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { ChangePasswordForm } from "@/components/change-password-form";
import { TopBar } from "@/components/top-bar";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const actor = await pageActor({ allowPendingReset: true });
  const { t } = await getPrefs();
  return (
    <div className="min-h-screen">
      <TopBar user={{ name: actor.name, nameAr: actor.nameAr, email: actor.email, isFounder: actor.isFounder }} context={{ title: t("brand"), pill: t("reset.change") }} />
      <main className="flex items-center justify-center p-4 pt-12">
        <div className="panel w-full max-w-sm space-y-4 p-8 shadow-glow">
          <div>
            <div className="kicker">{actor.mustResetPassword ? t("reset.required") : t("reset.change")}</div>
            <h1 className="mt-1 text-lg font-semibold text-white">{t("reset.title")}</h1>
            <p className="mt-1 text-xs text-slate-400">{actor.mustResetPassword ? t("reset.temp") : t("reset.signedInAs", { email: actor.email })}</p>
          </div>
          <ChangePasswordForm />
        </div>
      </main>
    </div>
  );
}
