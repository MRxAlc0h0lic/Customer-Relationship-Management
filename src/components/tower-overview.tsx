"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { ago, compact, dateTime } from "@/lib/format";
import { Badge, ErrorNote, Modal, Stat } from "./ui";

type Overview = {
  totals: Record<string, number>;
  companies: {
    id: string; slug: string; name: string; nameAr: string; color: string; operationsPaused: boolean; pausedReason: string | null;
    pipelineValue: number; openDeals: number; wonValue: number; wonDeals: number; activeLeads: number; overdueTasks: number;
    activePrCampaigns: number; coverageItems: number; coverageReach: number; members: number; liveUsers: number;
  }[];
  liveUsers: { id: string; name: string; email: string; systemRole: string; lastSeenAt: string; currentRoute: string | null; companyName: string | null }[];
  alerts: { level: "critical" | "warning" | "info"; message: string; href?: string }[];
  recentAudit: { id: string; action: string; entity: string; createdAt: string; actor: { name: string } | null; company: { name: string } | null }[];
};

export function TowerOverview({ initial }: { initial: Overview }) {
  const [d, setD] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pausing, setPausing] = useState<Overview["companies"][number] | null>(null);
  const [reason, setReason] = useState("");

  const refresh = useCallback(() => apiFetch<Overview>("/api/founder/overview").then(setD).catch((e) => setError(e.message)), []);
  useEffect(() => {
    const t = setInterval(refresh, 20_000);
    return () => clearInterval(t);
  }, [refresh]);

  async function setPaused(id: string, paused: boolean, why?: string) {
    try {
      await apiFetch(`/api/founder/companies/${id}/pause`, { method: "POST", json: { paused, reason: why } });
      setPausing(null);
      setReason("");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    }
  }

  const t = d.totals;
  return (
    <div className="space-y-6">
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Group pipeline" value={compact(t.pipelineValue)} hint="open deal value, all companies" />
        <Stat label="Won revenue" value={compact(t.wonValue)} />
        <Stat label="Live users" value={<span className="text-emerald-300">{t.liveUsers}</span>} hint="active in the last 2 minutes" />
        <Stat label="Active leads" value={t.activeLeads} hint={<span className={t.overdueTasks ? "text-rose-300" : ""}>{t.overdueTasks} overdue tasks</span>} />
        <Stat label="Suspended users" value={t.suspendedUsers} />
        <Stat label="Frozen workflows" value={t.frozenRecords} hint={<Link className="text-accent" href="/control-tower/frozen">review →</Link>} />
        <Stat label="Failed logins (24h)" value={<span className={t.failedLogins24h >= 5 ? "text-rose-300" : ""}>{t.failedLogins24h}</span>} />
        <Stat label="Paused companies" value={d.companies.filter((c) => c.operationsPaused).length} />
      </div>

      <section className="panel overflow-x-auto p-5">
        <div className="kicker mb-3">companies — operations switchboard</div>
        <table className="table-base">
          <thead>
            <tr><th>Company</th><th>Pipeline</th><th>Won</th><th>Leads</th><th>Overdue</th><th>PR active</th><th>Coverage reach</th><th>Team</th><th>Live</th><th>Operations</th></tr>
          </thead>
          <tbody>
            {d.companies.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link href={`/c/${c.slug}`} className="flex items-center gap-2 hover:text-accent">
                    <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                    <span className="font-medium">{c.name}</span>
                    <span className="text-xs text-slate-500" dir="rtl">{c.nameAr}</span>
                  </Link>
                </td>
                <td className="font-mono">{compact(c.pipelineValue)} <span className="text-slate-500">({c.openDeals})</span></td>
                <td className="font-mono">{compact(c.wonValue)}</td>
                <td className="font-mono">{c.activeLeads}</td>
                <td className={`font-mono ${c.overdueTasks ? "text-rose-300" : ""}`}>{c.overdueTasks}</td>
                <td className="font-mono">{c.activePrCampaigns}</td>
                <td className="font-mono">{compact(c.coverageReach)}</td>
                <td className="font-mono">{c.members}</td>
                <td className="font-mono text-emerald-300">{c.liveUsers}</td>
                <td>
                  {c.operationsPaused ? (
                    <button className="btn !py-0.5 border border-amber-400/50 bg-amber-400/10 text-xs text-amber-200" onClick={() => setPaused(c.id, false)} title={c.pausedReason ?? ""}>
                      ⏸ Paused — resume
                    </button>
                  ) : (
                    <button className="btn-ghost !py-0.5 text-xs" onClick={() => setPausing(c)}>● Running — pause</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="panel p-5">
          <div className="kicker mb-3">alerts</div>
          <ul className="space-y-2 text-sm">
            {d.alerts.length === 0 && <li className="text-slate-500">All clear.</li>}
            {d.alerts.map((a, i) => (
              <li key={i} className="flex items-start gap-2">
                <Badge tone={a.level === "critical" ? "rose" : a.level === "warning" ? "amber" : "sky"}>{a.level}</Badge>
                {a.href ? <Link className="hover:text-accent" href={a.href}>{a.message}</Link> : <span>{a.message}</span>}
              </li>
            ))}
          </ul>
        </section>
        <section className="panel p-5">
          <div className="kicker mb-3">live now</div>
          <ul className="space-y-2 text-sm">
            {d.liveUsers.length === 0 && <li className="text-slate-500">Nobody online.</li>}
            {d.liveUsers.map((u) => (
              <li key={u.id} className="flex items-start justify-between gap-2">
                <span>
                  <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  {u.name}
                  <div className="ml-4 font-mono text-[11px] text-slate-500">{u.companyName ?? "launcher"} · {u.currentRoute}</div>
                </span>
                <span className="font-mono text-[11px] text-slate-500">{ago(u.lastSeenAt)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="kicker">recent changes</div>
            <Link className="text-xs text-accent hover:underline" href="/control-tower/audit">full trail →</Link>
          </div>
          <ul className="space-y-2 text-sm">
            {d.recentAudit.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-2">
                <span><span className="text-slate-300">{a.actor?.name ?? "system"}</span> <span className="text-accent">{a.action}</span> {a.entity} <span className="text-slate-500">· {a.company?.name ?? "global"}</span></span>
                <span className="whitespace-nowrap font-mono text-[11px] text-slate-500">{dateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <Modal open={!!pausing} onClose={() => setPausing(null)} title={`Pause operations — ${pausing?.name ?? ""}`}>
        <form onSubmit={(e) => { e.preventDefault(); if (pausing) setPaused(pausing.id, true, reason || undefined); }} className="space-y-4">
          <p className="text-sm text-slate-300">All non-founder writes in this company will be rejected (HTTP 423) until you resume. Reads stay available.</p>
          <div><label className="label" htmlFor="pause-reason">Reason (shown to the team)</label><input id="pause-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setPausing(null)}>Cancel</button><button className="btn-danger">Pause operations</button></div>
        </form>
      </Modal>
    </div>
  );
}
