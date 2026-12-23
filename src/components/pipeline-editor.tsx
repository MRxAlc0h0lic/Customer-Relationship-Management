"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { ErrorNote } from "./ui";

interface Stage { id?: string; name: string; probability: number; isWon: boolean; isLost: boolean; color: string }
interface Pipeline { id: string; name: string; isDefault: boolean; stages: Stage[] }

const blank = (): Pipeline => ({
  id: "",
  name: "New pipeline",
  isDefault: false,
  stages: [
    { name: "New", probability: 10, isWon: false, isLost: false, color: "#38bdf8" },
    { name: "Won", probability: 100, isWon: true, isLost: false, color: "#34d399" },
    { name: "Lost", probability: 0, isWon: false, isLost: true, color: "#fb7185" },
  ],
});

export function PipelineEditor({ company, pipelines, canEdit }: { company: string; pipelines: Pipeline[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Pipeline | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!editing) return;
    setError(null);
    try {
      const body = { name: editing.name, isDefault: editing.isDefault, stages: editing.stages };
      if (editing.id) await apiFetch(`/api/c/${company}/pipelines/${editing.id}`, { method: "PUT", json: body });
      else await apiFetch(`/api/c/${company}/pipelines`, { method: "POST", json: body });
      setEditing(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    }
  }
  async function remove(id: string) {
    if (!window.confirm("Delete this pipeline? It must have no deals.")) return;
    try {
      await apiFetch(`/api/c/${company}/pipelines/${id}`, { method: "DELETE" });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  }
  const upd = (i: number, patch: Partial<Stage>) => setEditing((p) => p && { ...p, stages: p.stages.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const moveStage = (i: number, d: -1 | 1) =>
    setEditing((p) => {
      if (!p) return p;
      const st = [...p.stages];
      const j = i + d;
      if (j < 0 || j >= st.length) return p;
      [st[i], st[j]] = [st[j], st[i]];
      return { ...p, stages: st };
    });

  return (
    <section className="panel p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="kicker">pipelines &amp; stages</div>
        {canEdit && !editing && <button className="btn-ghost text-xs" onClick={() => setEditing(blank())}>+ New pipeline</button>}
      </div>
      <ErrorNote error={error} />
      {!editing ? (
        <div className="space-y-3">
          {pipelines.map((p) => (
            <div key={p.id} className="rounded-lg border border-ink-600 p-3">
              <div className="flex items-center justify-between">
                <div className="font-medium text-white">{p.name} {p.isDefault && <span className="ml-1 text-xs text-accent">default</span>}</div>
                {canEdit && (
                  <div className="flex gap-1">
                    <button className="btn-ghost !py-0.5 text-xs" onClick={() => setEditing(JSON.parse(JSON.stringify(p)))}>Edit</button>
                    <button className="btn-danger !py-0.5 text-xs" onClick={() => remove(p.id)}>Delete</button>
                  </div>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {p.stages.map((s) => (
                  <span key={s.id} className="rounded border px-2 py-0.5 text-xs" style={{ borderColor: s.color, color: s.color }}>{s.name} · {s.probability}%</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <input className="input max-w-xs" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} aria-label="Pipeline name" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editing.isDefault} onChange={(e) => setEditing({ ...editing, isDefault: e.target.checked })} /> default</label>
          </div>
          {editing.stages.map((s, i) => (
            <div key={i} className="grid grid-cols-[1fr_80px_60px_auto_auto_auto] items-center gap-2">
              <input className="input" value={s.name} onChange={(e) => upd(i, { name: e.target.value })} aria-label="Stage name" />
              <input className="input" type="number" min={0} max={100} value={s.probability} onChange={(e) => upd(i, { probability: Number(e.target.value) })} aria-label="Probability" />
              <input type="color" className="h-9 w-full rounded bg-transparent" value={s.color} onChange={(e) => upd(i, { color: e.target.value })} aria-label="Color" />
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={s.isWon} onChange={(e) => upd(i, { isWon: e.target.checked, isLost: false })} />won</label>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={s.isLost} onChange={(e) => upd(i, { isLost: e.target.checked, isWon: false })} />lost</label>
              <div className="flex gap-1">
                <button className="btn-ghost !px-2 !py-0.5 text-xs" onClick={() => moveStage(i, -1)} aria-label="Move up">↑</button>
                <button className="btn-ghost !px-2 !py-0.5 text-xs" onClick={() => moveStage(i, 1)} aria-label="Move down">↓</button>
                <button className="btn-danger !px-2 !py-0.5 text-xs" onClick={() => setEditing({ ...editing, stages: editing.stages.filter((_, j) => j !== i) })} aria-label="Remove stage">✕</button>
              </div>
            </div>
          ))}
          <div className="flex justify-between">
            <button className="btn-ghost text-xs" onClick={() => setEditing({ ...editing, stages: [...editing.stages, { name: "Stage", probability: 50, isWon: false, isLost: false, color: "#38bdf8" }] })}>+ Stage</button>
            <div className="flex gap-2">
              <button className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn-primary" onClick={save}>Save pipeline</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
