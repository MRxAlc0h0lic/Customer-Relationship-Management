"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import { usePrefs } from "./prefs";
import { Badge, ErrorNote, Modal, Stat } from "./ui";
import { FounderDevices, FounderShiftLog } from "./founder-attendance-log";
import { CompanyTag, MethodBadge, StatusPill, useAttFormat, type BoardRow, type Counts, type Log, type Rules, type Tag } from "./attendance-panel";

interface CompanyBlock {
  company: Tag & { rules: Rules };
  counts: Counts;
  shiftsHere: number;
  workingHereNow: number;
}
interface Monitor {
  date: string;
  totals: Counts;
  people: BoardRow[];
  companies: CompanyBlock[];
  tags: Tag[];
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
  | { kind: "manual"; companyId: string | null; userId: string; who: string; date: string; tags: Tag[] };

/**
 * Founder Control Tower view of the single group-wide attendance record: totals, a per-company
 * breakdown, and everyone (each person once) with where they are working, plus adjust / manual entry.
 */
type View = "live" | "log" | "devices";

/** Top-of-Control-Tower entry to the all-companies attendance & biometrics view. */
export function AttendanceTowerCard() {
  const { lang, t } = usePrefs();
  return (
    <Link href="/control-tower/attendance" className="panel mb-4 flex items-center gap-4 p-4 transition hover:border-accent/60">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-lg text-accent" aria-hidden>☝</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-white">{t("att.monitorNav")}</span>
        <span className="block text-xs text-slate-400">{t("att.towerCard")}</span>
      </span>
      <span className="text-accent" aria-hidden>{lang === "ar" ? "←" : "→"}</span>
    </Link>
  );
}

/**
 * Founder "All-companies attendance & biometrics": the live board, the filterable shift log with
 * CSV export, and the fingerprint (device) review — for all six companies in one place.
 */
export function FounderAttendance({ today }: { today: string }) {
  const { t } = usePrefs();
  const [view, setView] = useState<View>("live");
  const [tags, setTags] = useState<Tag[]>([]);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    try {
      const v = new URLSearchParams(window.location.search).get("view");
      if (v === "log" || v === "devices") setView(v);
    } catch {
      /* ignore */
    }
  }, []);
  const pick = (v: View) => {
    setView(v);
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("view", v);
      window.history.replaceState(null, "", u);
    } catch {
      /* ignore */
    }
  };
  return (
    <div className="space-y-5">
      <div className="seg" role="tablist" aria-label={t("att.monitorNav")}>
        {(["live", "log", "devices"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={view === k} className="seg-opt" onClick={() => pick(k)}>
            {k === "live" ? t("att.v.live") : k === "log" ? t("att.v.log") : t("att.v.devices")}
          </button>
        ))}
      </div>
      {view === "live" && <LiveBoard today={today} onTags={setTags} />}
      {view === "log" && <TagsLoader today={today} tags={tags} onTags={setTags}>{(tg) => <FounderShiftLog key={nonce} today={today} tags={tg} onAdjust={(log, who) => setEdit({ kind: "log", log, who })} />}</TagsLoader>}
      {view === "devices" && <TagsLoader today={today} tags={tags} onTags={setTags}>{(tg) => <FounderDevices tags={tg} />}</TagsLoader>}
      {edit && <EditModal edit={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setNonce((n) => n + 1); }} />}
    </div>
  );
}

/** The company list comes with the monitor payload; load it once if another tab is opened first. */
function TagsLoader({ today, tags, onTags, children }: { today: string; tags: Tag[]; onTags: (t: Tag[]) => void; children: (tags: Tag[]) => React.ReactNode }) {
  useEffect(() => {
    if (tags.length) return;
    apiFetch<Monitor>(`/api/founder/attendance?date=${today}`).then((m) => onTags(m.tags), () => undefined);
  }, [tags.length, today, onTags]);
  return <>{children(tags)}</>;
}

function LiveBoard({ today, onTags }: { today: string; onTags: (t: Tag[]) => void }) {
  const { lang, t } = usePrefs();
  const f = useAttFormat();
  const [date, setDate] = useState(today);
  const [data, setData] = useState<Monitor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [company, setCompany] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "ON_SHIFT" | "ABSENT" | "late">("all");
  const [edit, setEdit] = useState<Edit | null>(null);

  const load = useCallback(
    () =>
      apiFetch<Monitor>(`/api/founder/attendance?date=${date}`).then(
        (m) => {
          setData(m);
          onTags(m.tags);
        },
        (e) => setError((e as Error).message),
      ),
    [date, onTags],
  );
  useEffect(() => {
    void load();
    if (date !== today) return;
    const h = setInterval(load, 60_000); // live view: refresh every minute
    return () => clearInterval(h);
  }, [load, date, today]);

  const name = (u: { name: string; nameAr: string | null }) => (lang === "ar" && u.nameAr ? u.nameAr : u.name);
  const rows = (data?.people ?? []).filter(
    (r) =>
      (filter === "all" || (filter === "late" ? r.late : r.status === filter)) &&
      // A company filter shows its members (founders excluded) plus anyone whose shift is tagged there.
      (!company || r.workingAt?.id === company || (r.user.role !== "FOUNDER_ADMIN" && r.user.companyIds?.includes(company)) || r.logs.some((l) => l.company?.id === company)),
  );
  const selected = data?.companies.find((c) => c.company.id === company)?.company ?? null;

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
        {data && (
          <label>
            <span className="label">{t("att.f.company")}</span>
            <select className="input !w-auto" value={company ?? ""} onChange={(e) => setCompany(e.target.value || null)}>
              <option value="">{t("att.f.all")}</option>
              {data.tags.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
        {date === today && <span className="ms-auto text-xs text-emerald-300">● {t("att.live")}</span>}
      </div>
      <ErrorNote error={error} />
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label={t("att.k.present")} value={`${data.totals.present}/${data.totals.members}`} hint={t("att.k.people")} />
            <Stat label={t("att.k.onShift")} value={data.totals.onShift} />
            <Stat label={t("att.k.late")} value={data.totals.late} accent={data.totals.late ? "rgb(var(--c-amber-300))" : undefined} />
            <Stat label={t("att.k.absent")} value={data.totals.absent} accent={data.totals.absent ? "rgb(var(--c-rose-300))" : undefined} />
            <Stat label={t("att.k.verified")} value={<span dir="ltr">{data.totals.biometric} ☝ · {data.totals.fallback} ⌁</span>} />
          </div>

          <section className="panel overflow-x-auto">
            <div className="px-4 pt-3">
              <h3 className="font-semibold text-white">{t("att.byCompany")}</h3>
              <p className="text-xs text-slate-400">{t("att.byCompanyHint")}</p>
            </div>
            <table className="table-base mt-2">
              <thead>
                <tr>
                  <th>{t("att.c.company")}</th>
                  <th>{t("att.k.members")}</th>
                  <th>{t("att.k.hereNow")}</th>
                  <th>{t("att.k.late")}</th>
                  <th>{t("att.k.absent")}</th>
                  <th>{t("att.rules")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.companies.map((c) => (
                  <tr key={c.company.id} className={company === c.company.id ? "bg-ink-800" : undefined}>
                    <td>
                      <button className="inline-flex items-center gap-2 font-medium text-slate-100 hover:text-accent" onClick={() => setCompany(company === c.company.id ? null : c.company.id)} aria-pressed={company === c.company.id}>
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.company.color }} />
                        {c.company.name}
                      </button>
                    </td>
                    <td className="font-mono">{c.counts.present}/{c.counts.members}</td>
                    <td className="font-mono text-emerald-300">{c.workingHereNow}<span className="text-slate-500"> · {c.shiftsHere}</span></td>
                    <td className={`font-mono ${c.counts.late ? "text-amber-300" : ""}`}>{c.counts.late}</td>
                    <td className={`font-mono ${c.counts.absent ? "text-rose-300" : ""}`}>{c.counts.absent}</td>
                    <td className="text-xs text-slate-400">
                      {c.company.rules.workStartTime} +{c.company.rules.graceMinutes}′{c.company.rules.requireBiometric ? " · ☝" : ""}
                      {c.company.rules.allowedGeoRadiusM ? ` · ⌖${c.company.rules.allowedGeoRadiusM}m` : ""}
                    </td>
                    <td className="text-end">
                      <Link href={`/c/${c.company.slug}/attendance`} className="text-xs text-accent hover:underline">{t("att.openWorkspace")}</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="panel overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
              <div>
                <h3 className="flex items-center gap-2 font-semibold text-white">
                  {selected ? (
                    <>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: selected.color }} />
                      {selected.name}
                    </>
                  ) : (
                    t("att.everyone")
                  )}
                </h3>
                <p className="text-xs text-slate-400">{t("att.everyoneHint")}</p>
              </div>
            </div>
            <table className="table-base mt-2">
              <thead>
                <tr>
                  <th>{t("att.c.employee")}</th>
                  <th>{t("att.c.where")}</th>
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
                    <td>{r.status === "ABSENT" ? <span className="text-slate-500">—</span> : <CompanyTag tag={r.workingAt} />}</td>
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
                          <button key={l.id} className="btn-ghost !px-2 !py-0.5 text-xs" onClick={() => setEdit({ kind: "log", log: l, who: name(r.user) })} title={`${t("att.adjust")}${l.company ? ` · ${l.company.name}` : ""}`}>
                            ✎ {r.logs.length > 1 ? `#${i + 1}` : t("att.adjust")}
                          </button>
                        ))}
                        {r.status !== "ON_SHIFT" && (
                          <button
                            className="btn-ghost !px-2 !py-0.5 text-xs"
                            onClick={() => {
                              const own = data.tags.filter((c) => r.user.companyIds?.includes(c.id));
                              setEdit({ kind: "manual", companyId: company ?? (own.length === 1 ? own[0].id : null), userId: r.user.id, who: name(r.user), date: data.date, tags: r.user.role === "FOUNDER_ADMIN" ? data.tags : own });
                            }}
                          >
                            + {t("att.manual")}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-sm text-slate-500">{t("att.noneMatch")}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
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
  const [companyId, setCompanyId] = useState<string>(edit.kind === "manual" ? (edit.companyId ?? "") : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      if (edit.kind === "log") {
        await apiFetch(`/api/founder/attendance/logs/${edit.log.id}`, { method: "PATCH", json: { clockInAt: fromLocalInput(inAt), clockOutAt: fromLocalInput(outAt), notes } });
      } else {
        await apiFetch(`/api/founder/attendance`, { method: "POST", json: { companyId: companyId || null, userId: edit.userId, clockInAt: fromLocalInput(inAt), clockOutAt: fromLocalInput(outAt), notes } });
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
        {edit.kind === "manual" && (
          <label className="block">
            <span className="label">{t("att.workingFrom")}</span>
            <select className="input" value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
              <option value="">{t("att.noCompany")}</option>
              {edit.tags.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
        {log?.company && <p className="text-xs"><CompanyTag tag={log.company} /></p>}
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
