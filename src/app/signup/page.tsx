import { publicCompany } from "@/server/public-company";
import { SignupForm } from "@/components/auth-forms";

export const dynamic = "force-dynamic";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const company = await publicCompany((await searchParams).company);
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <SignupForm company={company} />
    </main>
  );
}
