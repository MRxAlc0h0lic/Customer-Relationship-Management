"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import { usePrefs } from "./prefs";
import { Badge, ErrorNote, Modal, Stat } from "./ui";
import { MethodBadge, StatusPill, useAttFormat, type BoardRow, type Counts, type Log, type Rules } from "./attendance-panel";

interface CompanyBlock {
  company: { id: string; slug: string; name: string; color: string; rules: Rules };
  counts: Counts;
  rows: BoardRow[];
}
interface Monitor {
  date: string;
  companies: CompanyBlock[];
  totals: Counts;
}

/** datetime-local value (browser's local time) ↔ ISO string. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

type Edit =
  | { kind: "log"; log: Log; who: string }
  | { kind: "manual"; companyId: string; userId: string; who: string; date: string };

export function FounderAttendance({ today }: { today: string }) {
  const { lang, t } = usePrefs();
  const f = useAttFormat();
  const [date, setDate] = useState(today);
  const [data, setData] = useState<Monitor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "ON_SHIFT" | "ABSENT" | "late">("all");
  const [edit, setEdit] = useState<Edit | null>(null);

  const load = useCallback(() => apiFetch<Monitor>(`/api/founder/attendance?date=${date}`).then(setData, (e) => setError((e as Error).message)), [date]);
  useEffect(() => {
    void load();
    if (date !== today) return;
    const h = setInterval(load, 60_000); // live view: refresh every minute
    return () => clearInterval(h);
  }, [load, date, today]);

  const name = (u: { name: string; nameAr: string | null }) => (lang === "ar" && u.nameAr ? u.nameAr : u.name);
  const shown = (rows: BoardRow[]) => rows.filter((r) => filter === "all" || (filter === "late" ? r.late : r.status === filter));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label>
          <span className="label">{t("att.c.date")}</span>
          <input type="date" className="input !w-auto" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
        <div className="seg" role="tablist" aria-label={t("att.filter")}>
          {(["all", "ON_SHIFT", "late", "ABSENT"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={filter === k} className="seg-opt" onClick={() => setFilter(k)}>
              {k === "all" ? t("att.f.all") : k === "late" ? t("att.k.late") : k === "ABSENT" ? t("att.k.absent") : t("att.k.onShift")}
            </button>
          ))}
        </div>
        {date === today && <span className="ms-auto text-xs text-emerald-300">● {t("att.live")}</span>}
      </div>
      <ErrorNote error={error} />
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label={t("att.k.present")} value={`${data.totals.present}/${data.totals.members}`} />
            <Stat label={t("att.k.onShift")} value={data.totals.onShift} />
            <Stat label={t("att.k.late")} value={data.totals.late} accent={data.totals.late ? "rgb(var(--c-amber-300))" : undefined} />
            <Stat label={t("att.k.absent")} value={data.totals.absent} accent={data.totals.absent ? "rgb(var(--c-rose-300))" : undefined} />
            <Stat label={t("att.k.verified")} value={<span dir="ltr">{data.totals.biometric} ☝ · {data.totals.fallback} ⌁</span>} />
          </div>

          <div className="panel overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>{t("att.c.company")}</th>
                  <th>{t("att.k.present")}</th>
                  <th>{t("att.k.onShift")}</th>
                  <th>{t("att.k.late")}</th>
                  <th>{t("att.k.absent")}</th>
                  <th>{t("att.k.verified")}</th>
                  <th>{t("att.rules")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.companies.map((c) => (
                  <tr key={c.company.id}>
                    <td>
                      <span className="inline-flex items-center gap-2 font-medium text-slate-100">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.company.color }} />
                        {c.company.name}
                      </span>
                    </td>
                    <td className="font-mono">{c.counts.present}/{c.counts.members}</td>
                    <td className="font-mono text-emerald-300">{c.counts.onShift}</td>
                    <td className={`font-mono ${c.counts.late ? "text-amber-300" : ""}`}>{c.counts.late}</td>
                    <td className={`font-mono ${c.counts.absent ? "text-rose-300" : ""}`}>{c.counts.absent}</td>
                    <td className="text-xs" dir="ltr">{c.counts.biometric} ☝ · {c.counts.fallback} ⌁</td>
                    <td className="text-xs text-slate-400">
                      {c.company.rules.workStartTime} +{c.company.rules.graceMinutes}′{c.company.rules.requireBiometric ? " · ☝" : ""}
                      {c.company.rules.allowedGeoRadiusM ? ` · ⌖${c.company.rules.allowedGeoRadiusM}m` : ""}
                    </td>
                    <td className="text-end">
                      <button className="btn-ghost !py-1 text-xs" aria-expanded={open === c.company.id} onClick={() => setOpen(open === c.company.id ? null : c.company.id)}>
                        {open === c.company.id ? t("att.hide") : t("att.details")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.companies
            .filter((c) => open === null || open === c.company.id)
            .map((c) => {
              const rows = shown(c.rows);
              if (open === null && !rows.length) return null;
              return (
                <section key={c.company.id} className="panel overflow-x-auto" style={{ ["--ws" as string]: c.company.color }}>
                  <div className="flex items-center justify-between gap-2 px-4 pt-3">
                    <h3 className="flex items-center gap-2 font-semibold text-white">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.company.color }} />
                      {c.company.name}
                    </h3>
                    <Link href={`/c/${c.company.slug}/attendance`} className="text-xs text-accent hover:underline">{t("att.openWorkspace")}</Link>
                  </div>
                  <table className="table-base mt-2">
                    <thead>
                      <tr>
                        <th>{t("att.c.employee")}</th>
                        <th>{t("att.c.status")}</th>
                        <th>{t("att.c.in")}</th>
                        <th>{t("att.c.out")}</th>
                        <th>{t("att.c.total")}</th>
                        <th>{t("att.c.method")}</th>
                        <th>{t("att.c.adjust")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.user.id}>
                          <td>
                            <div className="text-slate-100" dir="auto">{name(r.user)}</div>
                            <div className="text-[11px] text-slate-500">{r.user.email}</div>
                          </td>
                          <td>
                            <StatusPill status={r.status} late={r.late} />
                            {r.overridden && <span className="ms-1"><Badge tone="violet">{t("att.s.override")}</Badge></span>}
                          </td>
                          <td className="font-mono">{f.time(r.firstIn)}{r.lateMinutes > 0 && <span className="ms-1 text-[11px] text-amber-300">+{r.lateMinutes}′</span>}</td>
                          <td className="font-mono">{f.time(r.lastOut)}</td>
                          <td className="font-mono">{r.firstIn ? f.dur(r.totalMinutes) : "—"}</td>
                          <td><MethodBadge method={r.method} /></td>
                          <td>
                            <div className="flex flex-wrap gap-1">
                              {r.logs.map((l, i) => (
                                <button key={l.id} className="btn-ghost !px-2 !py-0.5 text-xs" onClick={() => setEdit({ kind: "log", log: l, who: name(r.user) })} title={t("att.adjust")}>
                                  ✎ {r.logs.length > 1 ? `#${i + 1}` : t("att.adjust")}
                                </button>
                              ))}
                              {r.status !== "ON_SHIFT" && r.user.role !== "—" && (
                                <button className="btn-ghost !px-2 !py-0.5 text-xs" onClick={() => setEdit({ kind: "manual", companyId: c.company.id, userId: r.user.id, who: name(r.user), date: data.date })}>
                                  + {t("att.manual")}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!rows.length && (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-sm text-slate-500">{t("att.noneMatch")}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </section>
              );
            })}
        </>
      )}
      {edit && <EditModal edit={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load(); }} />}
    </div>
  );
}

function EditModal({ edit, onClose, onSaved }: { edit: Edit; onClose: () => void; onSaved: () => void }) {
  const { t } = usePrefs();
  const log = edit.kind === "log" ? edit.log : null;
  const [inAt, setInAt] = useState(log ? toLocalInput(log.clockInAt) : `${edit.kind === "manual" ? edit.date : ""}T09:00`);
  const [outAt, setOutAt] = useState(log ? toLocalInput(log.clockOutAt) : "");
  const [notes, setNotes] = useState(log?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (edit.kind === "log") {
        await apiFetch(`/api/founder/attendance/logs/${edit.log.id}`, { method: "PATCH", json: { clockInAt: fromLocalInput(inAt), clockOutAt: fromLocalInput(outAt), notes } });
      } else {
        await apiFetch(`/api/founder/attendance`, { method: "POST", json: { companyId: edit.companyId, userId: edit.userId, clockInAt: fromLocalInput(inAt), clockOutAt: fromLocalInput(outAt), notes } });
      }
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`${edit.kind === "log" ? t("att.adjust") : t("att.manual")} — ${edit.who}`}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="text-xs text-slate-400">{t("att.overrideHint")}</p>
        <label className="block">
          <span className="label">{t("att.c.in")}</span>
          <input type="datetime-local" className="input" value={inAt} onChange={(e) => setInAt(e.target.value)} required />
        </label>
        <label className="block">
          <span className="label">{t("att.c.out")}</span>
          <input type="datetime-local" className="input" value={outAt} onChange={(e) => setOutAt(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t("att.c.notes")}</span>
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} required={edit.kind === "manual"} maxLength={500} placeholder={t("att.reason")} />
        </label>
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>{t("att.cancel")}</button>
          <button className="btn-primary" disabled={busy}>{t("att.save")}</button>
        </div>
      </form>
    </Modal>
  );
}
