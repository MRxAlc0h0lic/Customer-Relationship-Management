"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { dateTime } from "@/lib/format";
import { Badge, ErrorNote } from "./ui";

interface Row {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
  ip: string | null;
  diff: Record<string, { from: unknown; to: unknown }> | null;
  actor: { name: string; email: string } | null;
  company: { name: string } | null;
}

const fmt = (v: unknown) => (v === null || v === undefined ? "∅" : typeof v === "object" ? JSON.stringify(v) : String(v));

export function AuditViewer({ endpoint, companies }: { endpoint: string; companies?: { id: string; name: string }[] }) {
  const [data, setData] = useState<{ rows: Row[]; total: number; page: number } | null>(null);
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sp = new URLSearchParams({ page: String(page) });
    if (entity) sp.set("entity", entity);
    if (action) sp.set("action", action);
    if (companyId) sp.set("companyId", companyId);
    try {
      setData(await apiFetch(`${endpoint}?${sp}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  }, [endpoint, page, entity, action, companyId]);
  useEffect(() => { load(); }, [load]);

  const tone = (a: string) => (a.includes("delete") || a.includes("terminate") || a.includes("suspend") ? "rose" : a.includes("pause") || a.includes("freeze") ? "amber" : a === "create" ? "green" : "sky");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-[180px]" placeholder="entity (e.g. deals)" value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }} />
        <input className="input max-w-[180px]" placeholder="action (e.g. update)" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} />
        {companies && (
          <select className="input max-w-[200px]" value={companyId} onChange={(e) => { setCompanyId(e.target.value); setPage(1); }} aria-label="Company">
            <option value="">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <button className="btn-ghost" onClick={load}>Refresh</button>
      </div>
      <ErrorNote error={error} />
      <div className="panel overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>When</th><th>Actor</th><th>Company</th><th>Action</th><th>Entity</th><th>Changes</th></tr></thead>
          <tbody>
            {data?.rows.map((r) => (
              <Fragment key={r.id}>
                <tr className="cursor-pointer" onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <td className="whitespace-nowrap font-mono text-xs">{dateTime(r.createdAt)}</td>
                  <td>{r.actor?.name ?? "system"}</td>
                  <td className="text-slate-400">{r.company?.name ?? "global"}</td>
                  <td><Badge tone={tone(r.action)}>{r.action}</Badge></td>
                  <td className="font-mono text-xs">{r.entity}<span className="text-slate-500"> {r.entityId?.slice(-8)}</span></td>
                  <td className="text-xs text-slate-400">{r.diff ? `${Object.keys(r.diff).length} field(s)` : "—"} {open === r.id ? "▾" : "▸"}</td>
                </tr>
                {open === r.id && r.diff && (
                  <tr>
                    <td colSpan={6} className="bg-ink-850">
                      <table className="w-full font-mono text-xs">
                        <tbody>
                          {Object.entries(r.diff).map(([k, d]) => (
                            <tr key={k}>
                              <td className="w-48 py-1 pe-3 text-slate-400">{k}</td>
                              <td className="py-1 pe-3 text-rose-300 line-through decoration-rose-500/50" dir="auto">{fmt(d.from)}</td>
                              <td className="py-1 text-emerald-300" dir="auto">{fmt(d.to)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {r.ip && <div className="mt-1 text-[10px] text-slate-500">ip {r.ip}</div>}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {data && (
        <div className="flex items-center justify-end gap-2 text-xs text-slate-400">
          <span>{data.total} entries</span>
          <button className="btn-ghost !py-0.5" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
          <span>{page}</span>
          <button className="btn-ghost !py-0.5" disabled={page * 50 >= data.total} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
