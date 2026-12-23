import { pageCompanyCtx } from "@/server/http";
import { COMPANY_META, SCALE_LABELS, SEGMENT_LABELS, type CompanyKind } from "@/lib/companies";
import { Badge } from "@/components/ui";
import { RESOURCES } from "@/lib/resources";
import { can, ROLE_LABELS } from "@/lib/rbac";
import { CompanyNav } from "@/components/company-nav";

export default async function CompanyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ company: string }> }) {
  const { company } = await params;
  const ctx = await pageCompanyCtx(company);
  const meta = COMPANY_META[ctx.company.kind as CompanyKind];
  const s = { role: ctx.role, canViewContracts: ctx.canViewContracts };
  const base = `/c/${ctx.company.slug}`;
  const items: { href: string; label: string; section?: string }[] = [
    { href: base, label: "Dashboard", section: "Workspace" },
    { href: `${base}/contacts`, label: "Contacts" },
    { href: `${base}/pipeline`, label: "Pipeline & Deals" },
    { href: `${base}/leads`, label: "Leads" },
    { href: `${base}/activities`, label: "Tasks & Follow-ups" },
    { href: `${base}/pr`, label: "PR & Media" },
    ...meta.modules
      .filter((m) => can(s, RESOURCES[m].group, "read"))
      .map((m, i) => ({ href: `${base}/m/${m}`, label: RESOURCES[m].label, section: i === 0 ? meta.name : undefined })),
  ];
  const admin: { href: string; label: string; section?: string }[] = [];
  if (can(s, "contracts", "read")) admin.push({ href: `${base}/contracts`, label: "Contracts & HR" });
  if (can(s, "crm", "import") || can(s, "crm", "export")) admin.push({ href: `${base}/import`, label: "Import / Export" });
  if (can(s, "settings", "read")) admin.push({ href: `${base}/settings`, label: "Settings" });
  if (ctx.role === "FOUNDER_ADMIN" || ctx.role === "COMPANY_ADMIN") {
    admin.push({ href: `${base}/access`, label: "Users & access" });
    admin.push({ href: `${base}/audit`, label: "Audit log" });
  }
  if (admin.length) admin[0].section = "Administration";

  return (
    <div className="mx-auto flex max-w-[1500px] gap-6 px-4 py-6">
      <aside className="hidden w-56 shrink-0 lg:block">
        <div className="sticky top-20 space-y-4">
          <div className="panel p-4">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: ctx.company.color, boxShadow: `0 0 12px ${ctx.company.color}` }} />
              <span className="font-semibold text-white">{ctx.company.name}</span>
            </div>
            {ctx.company.legalName && ctx.company.legalName !== ctx.company.name && <div className="mt-0.5 text-xs text-slate-300">{ctx.company.legalName}</div>}
            <div className="mt-0.5 text-xs text-slate-400" dir="rtl">{ctx.company.nameAr}</div>
            <div className="mt-2 flex flex-wrap gap-1">
              <Badge>{SEGMENT_LABELS[ctx.company.targetSegment]}</Badge>
              {ctx.company.foundedYear && <Badge>est. {ctx.company.foundedYear}</Badge>}
              {ctx.company.scaleTier === "LARGE_DB" && <Badge tone="sky">{SCALE_LABELS.LARGE_DB}</Badge>}
              {ctx.company.lifecycleStatus === "PRE_LAUNCH" && <Badge tone="violet">pre-launch</Badge>}
            </div>
            <div className="mt-2 font-mono text-[10px] uppercase tracking-wider text-accent">{ROLE_LABELS[ctx.role]}</div>
          </div>
          <CompanyNav items={[...items, ...admin]} />
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="mb-4 lg:hidden">
          <CompanyNav items={[...items, ...admin]} compact />
        </div>
        {ctx.company.lifecycleStatus === "PRE_LAUNCH" && (
          <div className="mb-4 rounded-lg border border-violet-400/40 bg-violet-400/10 px-4 py-3 text-sm text-violet-200" role="status">
            <span className="font-semibold">{ctx.company.legalName ?? ctx.company.name}</span> is in pre-launch
            {ctx.company.launchDate ? ` — launching ${ctx.company.launchDate.toISOString().slice(0, 10)}` : " (upcoming)"}. Use the pipeline for waitlists, early institutional
            partners and first course runs.
            {ctx.company.scope && <div className="mt-1 text-xs text-violet-200/80">{ctx.company.scope}</div>}
            {ctx.company.scopeAr && <div className="mt-0.5 text-xs text-violet-200/80" dir="rtl">{ctx.company.scopeAr}</div>}
          </div>
        )}
        {ctx.paused && (
          <div className="mb-4 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200" role="status">
            {ctx.company.operationsPaused ? `Operations for ${ctx.company.name} are paused by the Founder${ctx.company.pausedReason ? `: ${ctx.company.pausedReason}` : "."}` : "Your operations in this company are paused by the Founder."}{" "}
            {ctx.role === "FOUNDER_ADMIN" ? "You can still make changes as Founder." : "The workspace is read-only until operations resume."}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
