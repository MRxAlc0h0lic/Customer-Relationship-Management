"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { usePrefs } from "./prefs";
import { Badge, Empty, ErrorNote, Stat } from "./ui";
import { CompanyTag, MethodBadge, StatusPill, useAttFormat, type Log, type Tag } from "./attendance-panel";

type ShiftRow = Log & { device: string | null };
interface LogResponse {
  from: string;
  to: string;
  total: number;
  truncated: boolean;
  rows: ShiftRow[];
  summary: { shifts: number; people: number; minutes: number; open: number; late: number; biometric: number; fallback: number; overridden: number };
}
const STATUS = ["OPEN", "ON_TIME", "LATE", "CHECKED_OUT", "MANUAL_OVERRIDE"] as const;

/** Group-wide shift log: one place to filter and export every clock-in / clock-out of all six companies. */
export function FounderShiftLog({ today, tags, onAdjust }: { today: string; tags: Tag[]; onAdjust?: (log: Log, who: string) => void }) {
  const { lang, t } = usePrefs();
  const f = useAttFormat();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [company, setCompany] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [data, setData] = useState<LogResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const params = useMemo(() => {
    const sp = new URLSearchParams({ from, to });
    if (company) sp.set("company", company);
    if (q.trim()) sp.set("q", q.trim());
    if (status) sp.set("status", status);
    if (method) sp.set("method", method);
    return sp.toString();
  }, [from, to, company, q, status, method]);

  const load = useCallback(() => {
    setError(null);
    return apiFetch<LogResponse>(`/api/founder/attendance/logs?${params}`).then(setData, (e) => setError((e as Error).message));
  }, [params]);
  useEffect(() => {
    const h = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(h);
  }, [load, q]);

  const name = (u?: { name: string; nameAr: string | null }) => (u ? (lang === "ar" && u.nameAr ? u.nameAr : u.name) : "—");
  const statusLabel = (s: string) =>
    s === "OPEN" ? t("att.k.onShift") : s === "LATE" ? t("att.s.late") : s === "ON_TIME" ? t("att.s.onTime") : s === "CHECKED_OUT" ? t("att.s.checkedOut") : t("att.s.override");

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-3 p-4">
        <label>
          <span className="label">{t("att.from")}</span>
          <input type="date" className="input !w-auto" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </label>
        <label>
          <span className="label">{t("att.to")}</span>
          <input type="date" className="input !w-auto" value={to} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} />
        </label>
        <label>
          <span className="label">{t("att.f.company")}</span>
          <select className="input !w-auto" value={company} onChange={(e) => setCompany(e.target.value)}>
            <option value="">{t("att.f.all")}</option>
            {tags.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
            <option value="none">{t("att.noCompany")}</option>
          </select>
        </label>
        <label className="min-w-[180px] flex-1">
          <span className="label">{t("att.c.employee")}</span>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("att.searchEmployee")} />
        </label>
        <label>
          <span className="label">{t("att.c.status")}</span>
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("att.f.all")}</option>
            {STATUS.map((s) => (
              <option key={s} value={s}>{statusLabel(s)}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t("att.c.method")}</span>
          <select className="input !w-auto" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="">{t("att.f.all")}</option>
            <option value="PASSKEY_BIOMETRIC">{t("att.m.biometric")}</option>
            <option value="DEVICE_PIN">{t("att.m.device")}</option>
          </select>
        </label>
        <a className="btn-primary" href={`/api/founder/attendance/export?${params}`} download>
          ⇩ {t("att.exportAll")}
        </a>
      </div>
      <ErrorNote error={error} />
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label={t("att.k.shifts")} value={data.summary.shifts} hint={t("att.k.peopleN", { n: data.summary.people })} />
            <Stat label={t("att.k.hours")} value={f.dur(data.summary.minutes)} />
            <Stat label={t("att.k.onShift")} value={data.summary.open} />
            <Stat label={t("att.k.late")} value={data.summary.late} accent={data.summary.late ? "rgb(var(--c-amber-300))" : undefined} />
            <Stat label={t("att.k.verified")} value={<span dir="ltr">{data.summary.biometric} ☝ · {data.summary.fallback} ⌁</span>} hint={data.summary.overridden ? `${data.summary.overridden} ${t("att.s.override")}` : undefined} />
          </div>
          <section className="panel overflow-x-auto">
            {data.rows.length === 0 ? (
              <div className="p-5"><Empty>{t("att.noneMatch")}</Empty></div>
            ) : (
              <table className="table-base">
                <thead>
                  <tr>
                    <th>{t("att.c.date")}</th>
                    <th>{t("att.c.employee")}</th>
                    <th>{t("att.c.company")}</th>
                    <th>{t("att.c.in")}</th>
                    <th>{t("att.c.out")}</th>
                    <th>{t("att.c.duration")}</th>
                    <th>{t("att.c.method")}</th>
                    <th>{t("att.c.status")}</th>
                    {onAdjust && <th />}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((l) => (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap">{f.day(l.date)}</td>
                      <td>
                        <div className="text-slate-100" dir="auto">{name(l.user)}</div>
                        <div className="text-[11px] text-slate-500">{l.user?.email}</div>
                      </td>
                      <td><CompanyTag tag={l.company} /></td>
                      <td className="font-mono">{f.time(l.clockInAt)}{l.lateMinutes > 0 && <span className="ms-1 text-[11px] text-amber-300">+{l.lateMinutes}′</span>}</td>
                      <td className="font-mono">{f.time(l.clockOutAt)}</td>
                      <td className="font-mono">{f.dur(l.durationMinutes)}</td>
                      <td>
                        <MethodBadge method={l.method} />
                        {l.device && <div className="mt-0.5 text-[11px] text-slate-500" dir="auto">{l.device}</div>}
                      </td>
                      <td><StatusPill status={l.clockOutAt ? l.status : "ON_SHIFT"} late={l.lateMinutes > 0} /></td>
                      {onAdjust && (
                        <td>
                          <button className="btn-ghost !px-2 !py-0.5 text-xs" onClick={() => onAdjust(l, name(l.user))}>✎ {t("att.adjust")}</button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {data.truncated && <p className="px-4 py-2 text-xs text-amber-300">{t("att.truncated", { n: data.rows.length, total: data.total })}</p>}
          </section>
        </>
      )}
    </div>
  );
}

interface DevicesResponse {
  people: {
    user: { id: string; name: string; nameAr: string | null; email: string; isFounder: boolean };
    companies: Tag[];
    devices: { id: string; deviceName: string; createdAt: string; lastUsedAt: string | null; transports: string[]; uses30d: number }[];
  }[];
  counts: { people: number; enrolled: number; devices: number };
}

/** Who has enrolled a fingerprint, on which devices, and how often each was used (last 30 days). */
export function FounderDevices({ tags }: { tags: Tag[] }) {
  const { lang, t } = usePrefs();
  const f = useAttFormat();
  const [data, setData] = useState<DevicesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "enrolled" | "missing">("all");
  const [company, setCompany] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    apiFetch<DevicesResponse>("/api/founder/attendance/devices").then(setData, (e) => setError((e as Error).message));
  }, []);
  const name = (u: { name: string; nameAr: string | null }) => (lang === "ar" && u.nameAr ? u.nameAr : u.name);
  const rows = (data?.people ?? []).filter(
    (p) =>
      (filter === "all" || (filter === "enrolled" ? p.devices.length > 0 : p.devices.length === 0)) &&
      (!company || p.user.isFounder || p.companies.some((c) => c.id === company)) &&
      (!q.trim() || `${p.user.name} ${p.user.nameAr ?? ""} ${p.user.email}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  return (
    <div className="space-y-4">
      <ErrorNote error={error} />
      {data && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Stat label={t("att.k.people")} value={data.counts.people} />
            <Stat label={t("att.k.enrolled")} value={`${data.counts.enrolled}/${data.counts.people}`} />
            <Stat label={t("att.devices")} value={data.counts.devices} />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="seg" role="tablist" aria-label={t("att.filter")}>
              {(["all", "enrolled", "missing"] as const).map((k) => (
                <button key={k} role="tab" aria-selected={filter === k} className="seg-opt" onClick={() => setFilter(k)}>
                  {k === "all" ? t("att.f.all") : k === "enrolled" ? t("att.k.enrolled") : t("att.notEnrolled")}
                </button>
              ))}
            </div>
            <select className="input !w-auto" value={company} onChange={(e) => setCompany(e.target.value)} aria-label={t("att.f.company")}>
              <option value="">{t("att.f.all")}</option>
              {tags.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input className="input max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("att.searchEmployee")} aria-label={t("att.c.employee")} />
          </div>
          <section className="panel overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>{t("att.c.employee")}</th>
                  <th>{t("att.c.company")}</th>
                  <th>{t("att.devices")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.user.id}>
                    <td>
                      <div className="text-slate-100" dir="auto">{name(p.user)} {p.user.isFounder && <Badge tone="amber">{t("role.founderBadge")}</Badge>}</div>
                      <div className="text-[11px] text-slate-500">{p.user.email}</div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-2">{p.user.isFounder ? <span className="text-xs text-slate-400">{t("att.f.all")}</span> : p.companies.map((c) => <CompanyTag key={c.id} tag={c} />)}</div>
                    </td>
                    <td>
                      {p.devices.length === 0 ? (
                        <Badge tone="rose">{t("att.notEnrolled")}</Badge>
                      ) : (
                        <ul className="space-y-0.5 text-xs">
                          {p.devices.map((d) => (
                            <li key={d.id} className="flex flex-wrap items-center gap-2">
                              <span className="text-slate-200" dir="auto">☝ {d.deviceName}</span>
                              <span className="text-slate-500">
                                {t("att.enrolledOn", { d: f.day(String(d.createdAt).slice(0, 10)) })} · {d.lastUsedAt ? t("att.lastUsed", { d: f.day(String(d.lastUsedAt).slice(0, 10)) }) : t("att.neverUsed")} · {t("att.uses30", { n: d.uses30d })}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-sm text-slate-500">{t("att.noneMatch")}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
