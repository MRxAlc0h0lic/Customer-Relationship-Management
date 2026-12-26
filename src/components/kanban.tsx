"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { compact, date } from "@/lib/format";
import { Badge, ErrorNote } from "./ui";
import { CompanyLogoLoader } from "./company-logo-loader";

interface Stage { id: string; name: string; color: string; probability: number; isWon: boolean; isLost: boolean }
interface Deal { id: string; title: string; value: number; currency: string; stageId: string; status: string; isFrozen: boolean; ownerId: string | null; ownerName: string | null; expectedCloseDate: string | null; contactId: string | null; contact: { firstName: string; lastName: string | null } | null }
interface Board { pipelines: { id: string; name: string }[]; pipeline: { id: string; name: string; stages: Stage[] } | null; deals: Deal[] }

export function Kanban({ company, canEdit, isFounder }: { company: string; canEdit: boolean; isFounder: boolean }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [pipelineId, setPipelineId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBoard(await apiFetch<Board>(`/api/c/${company}/board${pipelineId ? `?pipelineId=${pipelineId}` : ""}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load board");
    }
  }, [company, pipelineId]);
  useEffect(() => { load(); }, [load]);

  async function move(dealId: string, stageId: string) {
    if (!board) return;
    const deal = board.deals.find((d) => d.id === dealId);
    if (!deal || deal.stageId === stageId) return;
    const prev = board;
    setBoard({ ...board, deals: board.deals.map((d) => (d.id === dealId ? { ...d, stageId } : d)) }); // optimistic
    try {
      await apiFetch(`/api/c/${company}/r/deals/${dealId}`, { method: "PATCH", json: { stageId } });
      setError(null);
      load();
    } catch (e) {
      setBoard(prev);
      setError(e instanceof Error ? e.message : "Move failed");
    }
  }

  if (!board) return <CompanyLogoLoader slug={company} label="Loading board…" />;
  if (!board.pipeline) return <div className="text-sm text-slate-500">No pipeline configured. An admin can create one in Settings.</div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <select className="input !w-auto" value={board.pipeline.id} onChange={(e) => setPipelineId(e.target.value)} aria-label="Pipeline">
          {board.pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="text-xs text-slate-500">{board.deals.length} deals · {compact(board.deals.filter((d) => d.status === "OPEN").reduce((a, d) => a + Number(d.value), 0))} open value</span>
      </div>
      <ErrorNote error={error} />
      <div className="flex gap-3 overflow-x-auto pb-4">
        {board.pipeline.stages.map((s) => {
          const deals = board.deals.filter((d) => d.stageId === s.id);
          const total = deals.reduce((a, d) => a + Number(d.value), 0);
          return (
            <div
              key={s.id}
              className={`panel flex w-72 shrink-0 flex-col ${dragging ? "border-dashed" : ""}`}
              onDragOver={(e) => canEdit && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/deal");
                setDragging(null);
                if (id) move(id, s.id);
              }}
            >
              <div className="border-b border-ink-600 px-3 py-2" style={{ boxShadow: `inset 0 2px 0 ${s.color}` }}>
                <div className="flex items-center justify-between text-sm font-medium text-white">
                  <span>{s.name}</span>
                  <span className="font-mono text-xs text-slate-400">{deals.length}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-500">{compact(total)} · {s.probability}%</div>
              </div>
              <div className="flex min-h-[120px] flex-1 flex-col gap-2 p-2">
                {deals.map((d) => {
                  const movable = canEdit && (!d.isFrozen || isFounder);
                  return (
                    <div
                      key={d.id}
                      draggable={movable}
                      onDragStart={(e) => { e.dataTransfer.setData("text/deal", d.id); setDragging(d.id); }}
                      onDragEnd={() => setDragging(null)}
                      className={`card-soft rounded-box p-3 text-sm transition ${movable ? "cursor-grab hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-lg" : "opacity-80"}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span dir="auto" className="font-medium text-slate-100">{d.title}</span>
                        {d.isFrozen && <Badge tone="amber">frozen</Badge>}
                      </div>
                      <div className="mt-1 font-mono text-xs text-accent">{compact(d.value)} {d.currency}</div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                        {d.contact && d.contactId ? <Link className="hover:text-accent" href={`/c/${company}/contacts/${d.contactId}`}>{d.contact.firstName} {d.contact.lastName ?? ""}</Link> : <span />}
                        <span>{d.ownerName ?? "unassigned"} · {date(d.expectedCloseDate)}</span>
                      </div>
                      {canEdit && (
                        <select
                          className="input mt-2 !py-0.5 text-xs"
                          value={d.stageId}
                          disabled={!movable}
                          onChange={(e) => move(d.id, e.target.value)}
                          aria-label={`Move ${d.title}`}
                        >
                          {board.pipeline!.stages.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
