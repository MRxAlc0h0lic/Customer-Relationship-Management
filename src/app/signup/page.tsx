import { publicCompany } from "@/server/public-company";
import { getPrefs } from "@/server/prefs";
import { SignupForm } from "@/components/auth-forms";
import { TopBar } from "@/components/top-bar";

export const dynamic = "force-dynamic";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const [company, { t }] = await Promise.all([publicCompany((await searchParams).company), getPrefs()]);
  return (
    <div className="min-h-screen">
      <TopBar user={null} context={{ title: company?.shortName ?? t("brand"), pill: t("ctx.signUp"), color: company?.color }} />
      <main className="flex items-center justify-center p-4 pt-12">
        <SignupForm company={company} />
      </main>
    </div>
  );
}
