import { publicCompany } from "@/server/public-company";
import { LoginForm } from "@/components/auth-forms";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ company?: string; next?: string }> }) {
  const sp = await searchParams;
  const company = await publicCompany(sp.company);
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <LoginForm company={company} next={sp.next ?? null} />
    </main>
  );
}
