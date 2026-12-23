import { companiesForActor, pageActor } from "@/server/http";
import { Heartbeat } from "@/components/heartbeat";
import { TopBar } from "@/components/top-bar";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await pageActor();
  const companies = await companiesForActor(actor);
  return (
    <div className="min-h-screen">
      <TopBar
        user={{ name: actor.name, email: actor.email, isFounder: actor.isFounder }}
        companies={companies.map((c) => ({ slug: c.slug, name: c.name, color: c.color, role: c.role, suspended: c.suspended }))}
      />
      <Heartbeat companyIds={Object.fromEntries(companies.map((c) => [c.slug, c.id]))} />
      {children}
    </div>
  );
}
