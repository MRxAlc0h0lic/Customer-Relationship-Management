import { getPrefs } from "@/server/prefs";
import Link from "next/link";
import { pageActor } from "@/server/http";
import { listAllInvites } from "@/server/services/company-access";
import { ROLE_LABELS } from "@/lib/rbac";
import { dateTime } from "@/lib/format";
import { emailTypoHint } from "@/lib/email-hints";
import { Badge, Empty, PageHeader } from "@/components/ui";

type Row = { id: string; email: string; role: keyof typeof ROLE_LABELS; status: string; createdAt: string; acceptedAt: string | null; expiresAt: string | null; company: { name: string; slug: string; color: string } };

export default async function AllowlistPage() {
  const { t } = await getPrefs();
  const actor = await pageActor();
  const rows = (await listAllInvites(actor)) as unknown as Row[];
  return (
    <>
      <PageHeader
        kicker={t("ph.kicker.tower")}
        title={t("ph.allow.t")}
        subtitle={t("ph.allow.s")}
      />
      {rows.length === 0 ? (
        <Empty>No invites yet.</Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>Company</th><th>Email</th><th>Role</th><th>Status</th><th>Added</th><th>Accepted / expires</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link className="flex items-center gap-2 hover:underline" href={`/c/${r.company.slug}/access`}>
                      <span className="h-2 w-2 rounded-full" style={{ background: r.company.color }} />
                      {r.company.name}
                    </Link>
                  </td>
                  <td>
                    {r.email}
                    {emailTypoHint(r.email) && <div><Badge tone="amber">check email: {emailTypoHint(r.email)}?</Badge></div>}
                  </td>
                  <td><Badge tone="sky">{ROLE_LABELS[r.role]}</Badge></td>
                  <td><Badge tone={r.status === "PENDING" ? "amber" : r.status === "ACCEPTED" ? "green" : "rose"}>{r.status.toLowerCase()}</Badge></td>
                  <td className="font-mono text-xs">{dateTime(r.createdAt)}</td>
                  <td className="font-mono text-xs">{r.acceptedAt ? dateTime(r.acceptedAt) : r.expiresAt ? `expires ${dateTime(r.expiresAt)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
