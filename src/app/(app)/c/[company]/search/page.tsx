import Link from "next/link";
import { getPrefs } from "@/server/prefs";
import { pageCompanyCtx } from "@/server/http";
import { listRecords } from "@/server/services/resource";
import { listContacts } from "@/server/services/contacts";
import { can } from "@/lib/rbac";
import { COMPANY_META, type CompanyKind } from "@/lib/companies";
import { RESOURCES } from "@/lib/resources";
import { PageHeader, Empty, StatusBadge } from "@/components/ui";

type Hit = { id: string; title: string; status?: unknown; href: string };

/** Workspace-wide search (top-bar search box): leads, contacts, accounts, deals and tasks of this company only. */
export default async function SearchPage({ params, searchParams }: { params: Promise<{ company: string }>; searchParams: Promise<{ q?: string }> }) {
  const { lang, t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  const base = `/c/${ctx.company.slug}`;
  const s = { role: ctx.role, canViewContracts: ctx.canViewContracts };
  const groups: { key: string; label: string; hits: Hit[] }[] = [];
  if (q.length >= 2) {
    const take = { q, pageSize: 8, skipCount: true } as const;
    const label = (k: string) => (lang === "ar" ? RESOURCES[k].labelAr : RESOURCES[k].label);
    const jobs: Promise<void>[] = [];
    const add = (key: string, title: string, run: () => Promise<Hit[]>) =>
      jobs.push(run().then((hits) => void groups.push({ key, label: title, hits })).catch(() => undefined));
    if (can(s, "crm", "read")) {
      add("leads", label("leads"), async () => (await listRecords(ctx, "leads", take)).rows.map((r) => ({ id: String(r.id), title: String(r.title), status: r.status, href: `${base}/leads?open=${r.id}` })));
      add("contacts", t("ws.contacts"), async () =>
        ((await listContacts(ctx, take)).rows as Record<string, unknown>[]).map((r) => ({ id: String(r.id), title: [r.firstName, r.lastName].filter(Boolean).join(" ") + (r.organization ? ` — ${r.organization}` : ""), href: `${base}/contacts/${r.id}` })),
      );
      if (COMPANY_META[ctx.company.kind as CompanyKind].modules.includes("accounts"))
        add("accounts", label("accounts"), async () => (await listRecords(ctx, "accounts", take)).rows.map((r) => ({ id: String(r.id), title: String(r.name), status: r.status, href: `${base}/m/accounts?open=${r.id}` })));
      add("deals", label("deals"), async () => (await listRecords(ctx, "deals", take)).rows.map((r) => ({ id: String(r.id), title: String(r.title), status: r.status, href: `${base}/pipeline?view=table&open=${r.id}` })));
    }
    if (can(s, "activity", "read"))
      add("activities", t("ws.activities"), async () => (await listRecords(ctx, "activities", take)).rows.map((r) => ({ id: String(r.id), title: String(r.subject), status: r.status, href: `${base}/tasks` })));
    await Promise.all(jobs);
  }
  const order = ["leads", "contacts", "accounts", "deals", "activities"];
  groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const total = groups.reduce((n, g) => n + g.hits.length, 0);
  return (
    <>
      <PageHeader kicker={ctx.company.name} title={t("search.title")} subtitle={q ? t("search.for", { q }) : t("search.hint")} />
      {q.length >= 2 && total === 0 && <Empty>{t("search.none")}</Empty>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {groups.filter((g) => g.hits.length).map((g) => (
          <section key={g.key} className="panel p-4">
            <h2 className="kicker mb-2">{g.label}</h2>
            <ul className="divide-y divide-ink-700/70">
              {g.hits.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 py-2">
                  <Link href={h.href} className="truncate text-sm text-white hover:text-accent" dir="auto">{h.title}</Link>
                  {h.status ? <StatusBadge value={h.status} /> : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
