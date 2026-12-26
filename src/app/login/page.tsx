import { publicCompany } from "@/server/public-company";
import { LoginForm } from "@/components/auth-forms";
import { AuthStage } from "@/components/auth-stage";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ company?: string; next?: string }> }) {
  const sp = await searchParams;
  const company = await publicCompany(sp.company);
  return (
    <AuthStage color={company?.color} company={company?.slug}>
      <LoginForm company={company} next={sp.next ?? null} />
    </AuthStage>
  );
}
