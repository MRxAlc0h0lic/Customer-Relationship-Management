import { getPrefs } from "@/server/prefs";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { contactGraph } from "@/server/services/contacts";
import { HttpError } from "@/server/errors";
import { dateTime, money } from "@/lib/format";
import { Badge, PageHeader, StatusBadge } from "@/components/ui";

export default async function ContactGraphPage({ params }: { params: Promise<{ company: string; id: string }> }) {
  const { t } = await getPrefs();
  const { company, id } = await params;
  const ctx = await pageCompanyCtx(company);
  let g;
  try {
    g = await contactGraph(ctx, id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  const c = g.contact;
  const name = [c.firstName, c.lastName].filter(Boolean).join(" ");
  return (
    <>
      <PageHeader
        kicker={t("ph.graph")}
        title={name}
        subtitle={<span>{c.fullNameAr && <span dir="rtl" className="me-2">{c.fullNameAr}</span>}{c.jobTitle} {c.organization && `· ${c.organization}`}</span>}
        actions={<Link className="btn-ghost" href={`/c/${company}/contacts`}>← Contacts</Link>}
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="panel space-y-2 p-5 text-sm">
          <div className="kicker mb-2">profile</div>
          <div><span className="text-slate-500">Email:</span> {c.email ?? "—"}</div>
          <div><span className="text-slate-500">Phone:</span> {c.phone ?? "—"}</div>
          <div><span className="text-slate-500">Location:</span> {[c.city, c.country].filter(Boolean).join(", ") || "—"}</div>
          <div className="flex flex-wrap gap-1">{(c.tags as string[]).map((t) => <Badge key={t}>{t}</Badge>)}</div>
          {Object.keys((c.customFields as object) ?? {}).length > 0 && (
            <div className="mt-3 border-t border-ink-700 pt-3">
              {Object.entries(c.customFields as Record<string, unknown>).map(([k, v]) => (
                <div key={k}><span className="text-slate-500">{k}:</span> {String(v)}</div>
              ))}
            </div>
          )}
          <div className="kicker mb-2 mt-5">linked companies</div>
          <ul className="space-y-2">
            {g.companies.map((co) => (
              <li key={co.id} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ background: co.color }} />
                  {co.member ? <Link className="hover:text-accent" href={`/c/${co.slug}/contacts/${id}`}>{co.name}</Link> : co.name}
                </span>
                <StatusBadge value={co.relationship} />
              </li>
            ))}
          </ul>
        </section>

        <section className="panel p-5 xl:col-span-2">
          <div className="kicker mb-3">deals &amp; leads across the group</div>
          <table className="table-base">
            <thead><tr><th>Company</th><th>Title</th><th>Stage / status</th><th className="text-end">Value</th></tr></thead>
            <tbody>
              {g.deals.map((d) => (
                <tr key={d.id}>
                  <td><span className="me-2 inline-block h-2 w-2 rounded-full" style={{ background: d.company.color }} />{d.company.name}</td>
                  <td dir="auto">{d.title}{!d.editable && <span className="ms-2 text-[10px] text-slate-500">read-only</span>}</td>
                  <td>{d.stage} <StatusBadge value={d.status} /></td>
                  <td className="text-end font-mono">{d.value === null ? <span className="text-slate-600">restricted</span> : money(d.value, d.currency)}</td>
                </tr>
              ))}
              {g.leads.map((l) => (
                <tr key={l.id}>
                  <td><span className="me-2 inline-block h-2 w-2 rounded-full" style={{ background: l.company.color }} />{l.company.name}</td>
                  <td dir="auto">{l.title} <span className="text-[10px] text-slate-500">lead</span></td>
                  <td><StatusBadge value={l.status} /></td>
                  <td />
                </tr>
              ))}
              {g.deals.length + g.leads.length === 0 && <tr><td colSpan={4} className="text-slate-500">No deals or leads.</td></tr>}
            </tbody>
          </table>

          <div className="kicker mb-3 mt-8">cross-company timeline</div>
          <ol className="relative space-y-3 border-s border-ink-600 ps-5">
            {g.timeline.length === 0 && <li className="text-sm text-slate-500">No activity yet.</li>}
            {g.timeline.map((t) => (
              <li key={t.id} className="text-sm">
                <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full" style={{ background: t.company.color }} />
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="sky">{t.type}</Badge>
                  <span dir="auto" className="text-slate-100">{t.subject}</span>
                  <StatusBadge value={t.status} />
                  <span className="text-xs text-slate-500">{t.company.name} · {dateTime(t.at)}</span>
                </div>
                {t.body && <p dir="auto" className="mt-1 text-xs text-slate-400">{t.body}</p>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
