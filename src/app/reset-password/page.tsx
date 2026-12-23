import { pageActor } from "@/server/http";
import { ChangePasswordForm } from "@/components/change-password-form";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const actor = await pageActor({ allowPendingReset: true });
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="panel w-full max-w-sm space-y-4 p-8 shadow-glow">
        <div>
          <div className="kicker">{actor.mustResetPassword ? "password reset required" : "change password"}</div>
          <h1 className="mt-1 text-lg font-semibold text-white">Set a new password</h1>
          <p className="mt-1 text-xs text-slate-400">
            {actor.mustResetPassword ? "The Founder issued a temporary password for your account. Choose a new one to continue." : `Signed in as ${actor.email}`}
          </p>
        </div>
        <ChangePasswordForm />
      </div>
    </main>
  );
}
