import { companiesForActor, pageActor } from "@/server/http";
import { Heartbeat } from "@/components/heartbeat";

export const dynamic = "force-dynamic";

/** Signed-in area. Each section layout (company, Control Tower, personal pages) renders its own AppShell. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await pageActor();
  const companies = await companiesForActor(actor);
  return (
    <div className="min-h-screen">
      <Heartbeat companyIds={Object.fromEntries(companies.map((c) => [c.slug, c.id]))} />
      {children}
    </div>
  );
}
