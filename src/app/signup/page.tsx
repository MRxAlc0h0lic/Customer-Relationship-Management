import { publicCompany } from "@/server/public-company";
import { SignupForm } from "@/components/auth-forms";
import { AuthStage } from "@/components/auth-stage";

export const dynamic = "force-dynamic";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const company = await publicCompany((await searchParams).company);
  return (
    <AuthStage color={company?.color} company={company?.slug}>
      <SignupForm company={company} />
    </AuthStage>
  );
}
