import { publicCompany } from "@/server/public-company";
import { getPrefs } from "@/server/prefs";
import { LoginForm } from "@/components/auth-forms";
import { TopBar } from "@/components/top-bar";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ company?: string; next?: string }> }) {
  const sp = await searchParams;
  const [company, { t }] = await Promise.all([publicCompany(sp.company), getPrefs()]);
  return (
    <div className="min-h-screen">
      <TopBar user={null} context={{ title: company?.shortName ?? t("brand"), pill: t("ctx.signIn"), color: company?.color }} />
      <main className="flex items-center justify-center p-4 pt-12">
        <LoginForm company={company} next={sp.next ?? null} />
      </main>
    </div>
  );
}
