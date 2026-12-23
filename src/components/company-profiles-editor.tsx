"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import {
  LIFECYCLE_LABELS,
  LIFECYCLE_STATUSES,
  SCALE_LABELS,
  SCALE_TIERS,
  SEGMENT_LABELS,
  TARGET_SEGMENTS,
  type LifecycleStatus,
  type ScaleTier,
  type TargetSegment,
} from "@/lib/companies";
import { Badge, ErrorNote, Modal } from "./ui";

export interface ProfileRow {
  id: string;
  slug: string;
  name: string;
  nameAr: string;
  legalName: string | null;
  tagline: string;
  color: string;
  foundedYear: number | null;
  targetSegment: TargetSegment;
  lifecycleStatus: LifecycleStatus;
  scaleTier: ScaleTier;
  launchDate: string | null;
  scope: string | null;
  scopeAr: string | null;
}

export function CompanyProfilesEditor({ rows }: { rows: ProfileRow[] }) {
  const [editing, setEditing] = useState<ProfileRow | null>(null);
  return (
    <>
      <div className="panel overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>Company</th>
              <th>Founded</th>
              <th>Target segment</th>
              <th>Status</th>
              <th>Scale</th>
              <th>Scope</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
                    <span className="font-medium text-white">{r.name}</span>
                  </div>
                  {r.legalName && r.legalName !== r.name && <div className="text-xs text-slate-300">{r.legalName}</div>}
                  <div className="text-xs text-slate-400" dir="rtl">{r.nameAr}</div>
                </td>
                <td className="font-mono">{r.foundedYear ?? "—"}</td>
                <td><Badge>{SEGMENT_LABELS[r.targetSegment]}</Badge></td>
                <td>
                  <Badge tone={r.lifecycleStatus === "PRE_LAUNCH" ? "violet" : "green"}>{LIFECYCLE_LABELS[r.lifecycleStatus]}</Badge>
                  {r.launchDate && <div className="mt-1 font-mono text-[10px] text-slate-400">launch {r.launchDate.slice(0, 10)}</div>}
                </td>
                <td><Badge tone={r.scaleTier === "LARGE_DB" ? "sky" : "slate"}>{SCALE_LABELS[r.scaleTier]}</Badge></td>
                <td className="max-w-md text-xs text-slate-300">
                  <div className="line-clamp-2">{r.scope ?? "—"}</div>
                  {r.scopeAr && <div className="line-clamp-1 text-slate-400" dir="rtl">{r.scopeAr}</div>}
                </td>
                <td><button className="btn-ghost !py-0.5 text-xs" onClick={() => setEditing(r)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Edit profile — ${editing?.name ?? ""}`} wide>
        {editing && <ProfileForm key={editing.id} row={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}

function ProfileForm({ row, onDone }: { row: ProfileRow; onDone: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({
    name: row.name,
    nameAr: row.nameAr,
    legalName: row.legalName ?? "",
    tagline: row.tagline,
    foundedYear: row.foundedYear ? String(row.foundedYear) : "",
    targetSegment: row.targetSegment,
    lifecycleStatus: row.lifecycleStatus,
    scaleTier: row.scaleTier,
    launchDate: row.launchDate ? row.launchDate.slice(0, 10) : "",
    scope: row.scope ?? "",
    scopeAr: row.scopeAr ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/founder/companies/${row.id}`, { method: "PATCH", json: f });
      onDone();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  const input = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label" htmlFor={`cp-${k}`}>{label}</label>
      <input id={`cp-${k}`} className="input" value={f[k]} onChange={set(k)} {...props} />
    </div>
  );

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {input("name", "Display name", { required: true })}
        {input("nameAr", "Arabic name", { dir: "rtl" })}
        {input("legalName", "Full name")}
        {input("tagline", "Tagline")}
        {input("foundedYear", "Founded year", { inputMode: "numeric", placeholder: "e.g. 2017" })}
        {input("launchDate", "Launch date", { type: "date" })}
        <div>
          <label className="label" htmlFor="cp-seg">Target segment</label>
          <select id="cp-seg" className="input" value={f.targetSegment} onChange={set("targetSegment")}>
            {TARGET_SEGMENTS.map((s) => <option key={s} value={s}>{SEGMENT_LABELS[s]}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cp-life">Status</label>
          <select id="cp-life" className="input" value={f.lifecycleStatus} onChange={set("lifecycleStatus")}>
            {LIFECYCLE_STATUSES.map((s) => <option key={s} value={s}>{LIFECYCLE_LABELS[s]}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cp-scale">Scale tier</label>
          <select id="cp-scale" className="input" value={f.scaleTier} onChange={set("scaleTier")}>
            {SCALE_TIERS.map((s) => <option key={s} value={s}>{SCALE_LABELS[s]}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="cp-scope">Scope</label>
        <textarea id="cp-scope" className="input min-h-[70px]" value={f.scope} onChange={set("scope")} />
      </div>
      <div>
        <label className="label" htmlFor="cp-scopeAr">Scope (Arabic)</label>
        <textarea id="cp-scopeAr" className="input min-h-[70px]" dir="rtl" value={f.scopeAr} onChange={set("scopeAr")} />
      </div>
      <p className="text-xs text-slate-500">Blank fields keep their current value. Changes are written to the audit trail.</p>
      <ErrorNote error={error} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
      </div>
    </form>
  );
}
