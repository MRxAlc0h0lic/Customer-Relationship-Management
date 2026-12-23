import Link from "next/link";
import { db } from "@/server/db";
import { pageActor } from "@/server/http";
import { frozenRecords } from "@/server/services/founder";
import { dateTime } from "@/lib/format";
import { RESOURCES } from "@/lib/resources";
import { Empty, PageHeader } from "@/components/ui";
import { UnfreezeButton } from "@/components/unfreeze-button";

export default async function FrozenPage() {
  const actor = await pageActor();
  const [rows, companies] = await Promise.all([frozenRecords(actor), db.company.findMany({ select: { id: true, name: true, slug: true } })]);
  const co = Object.fromEntries(companies.map((c) => [c.id, c]));
  const href = (r: { resource: string; companyId: string }) => {
    const slug = co[r.companyId]?.slug;
    if (r.resource === "deals") return `/c/${slug}/pipeline?view=table`;
    if (r.resource === "pr-campaigns") return `/c/${slug}/pr`;
    return `/c/${slug}/m/${r.resource}`;
  };
  return (
    <>
      <PageHeader
        kicker="founder control tower"
        title="Frozen workflows"
        subtitle="Frozen records cannot be edited or deleted by anyone but the Founder. Freeze from any deal, PR campaign, event, cohort, brief or marketing campaign row."
      />
      {rows.length === 0 ? (
        <Empty>Nothing is frozen.</Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Company</th><th>Type</th><th>Record</th><th>Frozen at</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.resource}-${r.id}`}>
                  <td>{co[r.companyId]?.name}</td>
                  <td>{RESOURCES[r.resource]?.singular}</td>
                  <td><Link className="hover:text-accent" href={href(r)} dir="auto">{r.title}</Link></td>
                  <td className="font-mono text-xs">{dateTime(r.frozenAt)}</td>
                  <td className="text-right"><UnfreezeButton company={co[r.companyId]?.slug ?? ""} resource={r.resource} id={r.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
