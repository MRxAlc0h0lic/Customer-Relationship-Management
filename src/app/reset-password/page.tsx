import { pageActor } from "@/server/http";
import { getPrefs } from "@/server/prefs";
import { ChangePasswordForm } from "@/components/change-password-form";
import { AuthStage } from "@/components/auth-stage";
import { UserMenu } from "@/components/user-menu";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const actor = await pageActor({ allowPendingReset: true });
  const { lang, t } = await getPrefs();
  return (
    <AuthStage corner={<UserMenu name={lang === "ar" && actor.nameAr ? actor.nameAr : actor.name} email={actor.email} isFounder={actor.isFounder} />}>
      <div className="glass auth-card space-y-4">
        <div className="text-center">
          <div className="kicker">{actor.mustResetPassword ? t("reset.required") : t("reset.change")}</div>
          <h1 className="mt-1 text-[22px] font-bold text-white">{t("reset.title")}</h1>
          <p className="mt-1 text-xs text-slate-400">{actor.mustResetPassword ? t("reset.temp") : t("reset.signedInAs", { email: actor.email })}</p>
        </div>
        <ChangePasswordForm />
      </div>
    </AuthStage>
  );
}
