import Link from "next/link";
import { companiesForActor, pageActor } from "@/server/http";
import { Heartbeat } from "@/components/heartbeat";
import { UserMenu } from "@/components/user-menu";
import { WorkspaceSwitcher } from "@/components/workspace-switcher";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await pageActor();
  const companies = await companiesForActor(actor);
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-ink-600/70 bg-ink-950/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent/50 font-mono text-xs text-accent shadow-glow">CT</span>
            <span className="hidden text-sm font-semibold tracking-wide text-white md:inline">CONTROL TOWER</span>
          </Link>
          <WorkspaceSwitcher companies={companies.filter((c) => !c.suspended).map((c) => ({ slug: c.slug, name: c.name, color: c.color }))} isFounder={actor.isFounder} />
          <div className="ml-auto flex items-center gap-3">
            {actor.isFounder && <Link href="/control-tower" className="btn-ghost text-xs">Founder Tower</Link>}
            <UserMenu name={actor.name} email={actor.email} isFounder={actor.isFounder} />
          </div>
        </div>
      </header>
      <Heartbeat companyIds={Object.fromEntries(companies.map((c) => [c.slug, c.id]))} />
      {children}
    </div>
  );
}
