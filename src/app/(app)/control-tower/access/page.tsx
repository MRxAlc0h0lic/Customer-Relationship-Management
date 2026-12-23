import { getPrefs } from "@/server/prefs";
import { pageActor } from "@/server/http";
import { accessEvents } from "@/server/services/founder";
import { dateTime } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { t } = await getPrefs();
  const actor = await pageActor();
  const page = Math.max(1, Number((await searchParams).page ?? 1) || 1);
  const data = await accessEvents(actor, { page });
  const tone = (t: string) => (t === "LOGIN" ? "green" : t === "LOGIN_FAILED" || t === "ACCESS_DENIED" ? "rose" : "slate");
  return (
    <>
      <PageHeader kicker={t("ph.kicker.tower")} title={t("ph.tacc.t")} subtitle={t("ph.tacc.s")} />
      <div className="panel overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>When</th><th>Type</th><th>User</th><th>IP</th><th>Detail</th></tr></thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id}>
                <td className="font-mono text-xs">{dateTime(r.createdAt)}</td>
                <td><Badge tone={tone(r.type)}>{r.type}</Badge></td>
                <td>{r.user?.name ?? r.email ?? "—"}</td>
                <td className="font-mono text-xs">{r.ip ?? "—"}</td>
                <td className="max-w-md truncate text-xs text-slate-400">{r.detail ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex justify-end gap-2 text-xs">
        {page > 1 && <a className="btn-ghost" href={`?page=${page - 1}`}>Prev</a>}
        {page * 100 < data.total && <a className="btn-ghost" href={`?page=${page + 1}`}>Next</a>}
      </div>
    </>
  );
}
