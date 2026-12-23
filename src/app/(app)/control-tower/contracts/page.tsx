import Link from "next/link";
import { pageActor } from "@/server/http";
import { allContracts } from "@/server/services/contracts";
import { date, money } from "@/lib/format";
import { PageHeader, StatusBadge } from "@/components/ui";

export default async function AllContractsPage({ searchParams }: { searchParams: Promise<{ status?: string; type?: string }> }) {
  const actor = await pageActor();
  const sp = await searchParams;
  const rows = await allContracts(actor, sp);
  const soon = Date.now() + 30 * 86400000;
  return (
    <>
      <PageHeader kicker="founder control tower" title="All contracts" subtitle="Employees, partners, vendors and sponsors across every company. Edit, renew or terminate a contract from its company workspace." />
      <form className="mb-3 flex gap-2">
        <select name="type" defaultValue={sp.type ?? ""} className="input !w-auto" aria-label="Type">
          <option value="">All types</option>
          {["EMPLOYEE", "PARTNER", "VENDOR", "SPONSOR"].map((t) => <option key={t}>{t}</option>)}
        </select>
        <select name="status" defaultValue={sp.status ?? ""} className="input !w-auto" aria-label="Status">
          <option value="">All statuses</option>
          {["DRAFT", "ACTIVE", "SUSPENDED", "TERMINATED", "EXPIRED", "RENEWED"].map((t) => <option key={t}>{t}</option>)}
        </select>
        <button className="btn-ghost">Filter</button>
      </form>
      <div className="panel overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>Company</th><th>Title</th><th>Type</th><th>Party</th><th>Start</th><th>End</th><th>Renewal</th><th>Value</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const due = c.status === "ACTIVE" && [c.endDate, c.renewalDate].some((d) => d && new Date(d).getTime() < soon);
              return (
                <tr key={c.id}>
                  <td>
                    <Link className="flex items-center gap-2 hover:text-accent" href={`/c/${c.company.slug}/contracts`}>
                      <span className="h-2 w-2 rounded-full" style={{ background: c.company.color }} />
                      {c.company.name}
                    </Link>
                  </td>
                  <td dir="auto">{c.title}</td>
                  <td><StatusBadge value={c.type} /></td>
                  <td dir="auto">{c.partyName}</td>
                  <td className="font-mono text-xs">{date(c.startDate)}</td>
                  <td className={`font-mono text-xs ${due ? "text-amber-300" : ""}`}>{date(c.endDate)}</td>
                  <td className={`font-mono text-xs ${due ? "text-amber-300" : ""}`}>{date(c.renewalDate)}</td>
                  <td className="font-mono">{money(c.value, c.currency)}</td>
                  <td><StatusBadge value={c.status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
