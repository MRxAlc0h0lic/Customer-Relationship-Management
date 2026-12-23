import { companiesForActor, pageActor } from "@/server/http";
import { Heartbeat } from "@/components/heartbeat";
import { TopBar } from "@/components/top-bar";
import { topBarCompanies } from "@/server/topbar";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await pageActor();
  const companies = await companiesForActor(actor);
  return (
    <div className="min-h-screen">
      <TopBar
        user={{ name: actor.name, nameAr: actor.nameAr, email: actor.email, isFounder: actor.isFounder }}
        companies={topBarCompanies(companies)}
      />
      <Heartbeat companyIds={Object.fromEntries(companies.map((c) => [c.slug, c.id]))} />
      {children}
    </div>
  );
}
