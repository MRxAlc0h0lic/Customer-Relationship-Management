"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { apiFetch } from "@/lib/api-client";
import { APP_TIME_ZONE } from "@/lib/format";
import { usePrefs } from "./prefs";
import { Badge, Empty, ErrorNote, Stat } from "./ui";
import { CompanyLogoLoader } from "./company-logo-loader";

type Method = "PASSKEY_BIOMETRIC" | "DEVICE_PIN";
type Status = "ON_TIME" | "LATE" | "CHECKED_OUT" | "MANUAL_OVERRIDE";
export interface Tag {
  id: string;
  slug: string;
  name: string;
  color: string;
}
export interface Log {
  id: string;
  userId: string;
  user?: { name: string; nameAr: string | null; email: string };
  company: Tag | null;
  date: string;
  clockInAt: string;
  clockOutAt: string | null;
  durationMinutes: number | null;
  method: Method;
  clockOutMethod: Method | null;
  status: Status;
  lateMinutes: number;
  ipAddress: string | null;
  hasGeo: boolean;
  notes: string | null;
}
export interface Rules {
  workStartTime: string;
  graceMinutes: number;
  requireBiometric: boolean;
  allowedGeoRadiusM: number | null;
  officeLat: number | null;
  officeLng: number | null;
}
interface Mine {
  open: Log | null;
  history: Log[];
  credentials: { id: string; kind: "app" | "passkey"; deviceName: string; createdAt: string; lastUsedAt: string | null }[];
  /** Workspace the page was opened from (default tag), null on the global page. */
  current: string | null;
  companies: (Tag & { paused: boolean; rules: Rules })[];
  today: string;
}
export interface BoardRow {
  user: { id: string; name: string; nameAr: string | null; email: string; role: string; companyIds?: string[] };
  status: "ON_SHIFT" | "DONE" | "ABSENT";
  late: boolean;
  lateMinutes: number;
  firstIn: string | null;
  lastOut: string | null;
  totalMinutes: number;
  method: Method | null;
  overridden: boolean;
  workingAt: Tag | null;
  logs: Log[];
}

export function CompanyTag({ tag }: { tag: Tag | null }) {
  const { t } = usePrefs();
  if (!tag) return <span className="text-xs text-slate-500">{t("att.noCompany")}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-200">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tag.color }} aria-hidden />
      {tag.name}
    </span>
  );
}
export interface Counts {
  members: number;
  present: number;
  onShift: number;
  late: number;
  absent: number;
  biometric: number;
  fallback: number;
}

// ───────────── shared formatting ─────────────

export function useAttFormat() {
  const { lang } = usePrefs();
  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  return useMemo(
    () => ({
      time: (v: string | null) => (v ? new Date(v).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: APP_TIME_ZONE }) : "—"),
      day: (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }),
      dur: (min: number | null) => (min == null ? "—" : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`),
    }),
    [locale],
  );
}

export function MethodBadge({ method }: { method: Method | null }) {
  const { t } = usePrefs();
  if (!method) return <span className="text-slate-500">—</span>;
  return method === "PASSKEY_BIOMETRIC" ? <Badge tone="green">☝ {t("att.m.biometric")}</Badge> : <Badge tone="amber">⌁ {t("att.m.device")}</Badge>;
}

export function StatusPill({ status, late }: { status: string; late?: boolean }) {
  const { t } = usePrefs();
  const map: Record<string, [string, "green" | "sky" | "amber" | "rose" | "slate" | "violet"]> = {
    ON_TIME: [t("att.s.onTime"), "green"],
    LATE: [t("att.s.late"), "amber"],
    CHECKED_OUT: [t("att.s.checkedOut"), "slate"],
    MANUAL_OVERRIDE: [t("att.s.override"), "violet"],
    ON_SHIFT: [t("att.s.onShift"), "green"],
    DONE: [t("att.s.done"), "slate"],
    ABSENT: [t("att.s.absent"), "rose"],
  };
  const [label, tone] = map[status] ?? [status, "slate"];
  return (
    <span className="inline-flex items-center gap-1">
      <Badge tone={tone}>{label}</Badge>
      {late && status !== "LATE" && <Badge tone="amber">{t("att.s.late")}</Badge>}
    </span>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
function elapsed(from: string, now: number) {
  const s = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function deviceId() {
  try {
    let id = localStorage.getItem("cp_device_id");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("cp_device_id", id);
    }
    return id;
  } catch {
    return `session-${navigator.userAgent.length}-${screen.width}x${screen.height}`;
  }
}

function defaultDeviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${br}`;
}

function position(timeoutMs: number): Promise<{ lat: number; lng: number; accuracy: number } | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}

// ───────────── panel ─────────────

/**
 * The person's attendance. The same record whichever workspace it is opened from (`company`), or the
 * global page (no `company`): one fingerprint set, one open shift, tagged with a company.
 */
export function AttendancePanel({ company, isAdmin = false }: { company?: string; isAdmin?: boolean }) {
  const { t } = usePrefs();
  const f = useAttFormat();
  const base = company ? `/api/c/${company}/attendance` : "/api/attendance";
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [support, setSupport] = useState<{ webauthn: boolean; platform: boolean } | null>(null);
  const [enrolName, setEnrolName] = useState<string | null>(null);
  const [shareGeo, setShareGeo] = useState(false);
  /** Company slug a clock-in is tagged with ("" = none). */
  const [tag, setTag] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await apiFetch<Mine>(base);
      setData(d);
      setTag((cur) => cur ?? d.current ?? (d.companies.length === 1 ? d.companies[0].slug : ""));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [base]);

  useEffect(() => {
    void load();
    const wa = browserSupportsWebAuthn();
    (wa ? platformAuthenticatorIsAvailable() : Promise.resolve(false)).then((platform) => setSupport({ webauthn: wa, platform }));
    try {
      setShareGeo(localStorage.getItem("cp_att_geo") === "1");
    } catch {
      /* ignore */
    }
  }, [load]);

  useEffect(() => {
    if (!data?.open) return;
    const h = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(h);
  }, [data?.open]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      const err = e as Error;
      // The user dismissed the OS prompt: not an error worth shouting about.
      setError(err.name === "NotAllowedError" ? t("att.cancelled") : err.message);
    } finally {
      setBusy(false);
    }
  };

  const enrol = () =>
    run(async () => {
      const options = await apiFetch<Parameters<typeof startRegistration>[0]["optionsJSON"]>(`${base}/webauthn/register`, { method: "POST", json: {} });
      const response = await startRegistration({ optionsJSON: options });
      await apiFetch(`${base}/webauthn/register`, { method: "POST", json: { deviceName: (enrolName ?? "").trim() || defaultDeviceName(), response } });
      setEnrolName(null);
      setNotice(t("att.enrolled"));
      await load();
    });

  const removeDevice = (id: string) =>
    run(async () => {
      await apiFetch(`${base}/credentials/${id}`, { method: "DELETE" });
      await load();
    });

  const doClock = (action: "in" | "out", method: Method) =>
    run(async () => {
      const fenced = (r?: { allowedGeoRadiusM: number | null; officeLat: number | null; officeLng: number | null } | null) => !!(r?.allowedGeoRadiusM && r.officeLat != null && r.officeLng != null);
      // Untagged shifts must be inside some office fence too, so ask for location whenever any company has one.
      const geofenced = fenced(rules) || !!data?.companies.some((c) => fenced(c.rules));
      const geo = geofenced || shareGeo ? await position(geofenced ? 10_000 : 4_000) : null;
      if (geofenced && !geo) throw new Error(t("att.geoRequired"));
      let response: unknown;
      if (method === "PASSKEY_BIOMETRIC") {
        const options = await apiFetch<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(`${base}/webauthn/authenticate`, { method: "POST", json: {} });
        response = await startAuthentication({ optionsJSON: options });
      }
      await apiFetch(`${base}/clock`, { method: "POST", json: { action, method, response, deviceId: deviceId(), geo, ...(action === "in" ? { company: tag || null } : {}) } });
      setNotice(action === "in" ? t("att.clockedIn") : t("att.clockedOut"));
      await load();
    });

  const companyOf = (slug: string | null | undefined) => data?.companies.find((c) => c.slug === slug) ?? null;
  // Rules shown and applied: the open shift's company, else the company a clock-in would be tagged with.
  const ruleCompany = data?.open ? (data.open.company ? companyOf(data.open.company.slug) : null) : companyOf(tag);
  const rules: Rules | null = ruleCompany?.rules ?? null;

  if (!data) return error ? <ErrorNote error={error} /> : <div className="panel"><CompanyLogoLoader label={t("att.loading")} /></div>;

  const { open, credentials } = data;
  // Only browser passkeys can be used here; the phone app's key is listed but works only in the app.
  const enrolled = credentials.some((c) => c.kind === "passkey");
  const bioReady = !!support?.webauthn && enrolled;
  const fallbackAllowed = !rules?.requireBiometric;
  // Pausing is per company: it blocks clock-ins tagged there; clocking out is always possible.
  const tagPaused = !open && !!ruleCompany?.paused;
  const canClock = !tagPaused;
  const todayLogs = data.history.filter((l) => l.date === data.today);
  const todayMinutes = todayLogs.reduce((n, l) => n + (l.durationMinutes ?? 0), 0) + (open ? Math.floor((now - new Date(open.clockInAt).getTime()) / 60000) : 0);

  return (
    <div className="space-y-5">
      {/* ── Action card ── */}
      <section className="panel overflow-hidden">
        <div className="h-1" style={{ background: "var(--ws, rgb(var(--c-accent)))" }} />
        <div className="grid gap-5 p-5 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <div className="kicker">{t("att.shift")}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-4xl font-semibold tabular-nums text-white" aria-live="polite">{open ? elapsed(open.clockInAt, now) : "00:00:00"}</span>
              {open ? <StatusPill status={open.status} /> : <Badge>{t("att.notClockedIn")}</Badge>}
            </div>
            <p className="mt-2 text-sm text-slate-400">
              {open
                ? t("att.since", { time: f.time(open.clockInAt) }) + (open.company ? ` ${t("att.atCompany", { name: open.company.name })}` : "") + (open.lateMinutes ? ` · ${t("att.lateBy", { n: open.lateMinutes })}` : "")
                : rules
                  ? t("att.startsAt", { time: rules.workStartTime, grace: rules.graceMinutes })
                  : t("att.notClockedIn")}
              {" · "}
              {t("att.todayTotal", { d: f.dur(todayMinutes) })}
            </p>
            {!open && data.companies.length > 0 && (
              <label className="mt-3 flex max-w-sm items-center gap-2 text-sm">
                <span className="shrink-0 text-slate-400">{t("att.workingFrom")}</span>
                <select className="input !py-1.5" value={tag ?? ""} onChange={(e) => setTag(e.target.value)} disabled={busy}>
                  <option value="">{t("att.noCompany")}</option>
                  {data.companies.map((c) => (
                    <option key={c.slug} value={c.slug}>{c.name}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
              {rules?.requireBiometric && <Badge tone="sky">{t("att.r.bioOnly")}</Badge>}
              {rules?.allowedGeoRadiusM && rules.officeLat != null && <Badge tone="sky">{t("att.r.geo", { m: rules.allowedGeoRadiusM })}</Badge>}
              {support && !support.webauthn && <Badge tone="amber">{t("att.noWebauthn")}</Badge>}
              {support?.webauthn && !support.platform && <Badge tone="amber">{t("att.noSensor")}</Badge>}
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:min-w-[260px]">
            {canClock && !open && (
              <>
                {bioReady && (
                  <button className="btn-primary h-11 text-base" disabled={busy} onClick={() => doClock("in", "PASSKEY_BIOMETRIC")}>
                    ☝ {t("att.clockInBio")}
                  </button>
                )}
                {fallbackAllowed && (
                  <button className={bioReady ? "btn-ghost" : "btn-primary h-11 text-base"} disabled={busy} onClick={() => doClock("in", "DEVICE_PIN")}>
                    {t("att.clockInDevice")}
                  </button>
                )}
              </>
            )}
            {canClock && open && (
              <>
                {bioReady && (
                  <button className="btn h-11 bg-rose-500/90 text-base text-white hover:bg-rose-500" disabled={busy} onClick={() => doClock("out", "PASSKEY_BIOMETRIC")}>
                    ☝ {t("att.clockOutBio")}
                  </button>
                )}
                {fallbackAllowed && (
                  <button className={bioReady ? "btn-ghost" : "btn h-11 bg-rose-500/90 text-base text-white hover:bg-rose-500"} disabled={busy} onClick={() => doClock("out", "DEVICE_PIN")}>
                    {t("att.clockOutDevice")}
                  </button>
                )}
              </>
            )}
            {canClock && !bioReady && !fallbackAllowed && <p className="text-xs text-amber-300">{t("att.enrolFirst")}</p>}
            {!canClock && <p className="text-xs text-amber-300">{t("att.pausedHere", { name: ruleCompany?.name ?? "" })}</p>}
            {!rules?.allowedGeoRadiusM && (
              <label className="flex items-center gap-2 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={shareGeo}
                  onChange={(e) => {
                    setShareGeo(e.target.checked);
                    try {
                      localStorage.setItem("cp_att_geo", e.target.checked ? "1" : "0");
                    } catch {
                      /* ignore */
                    }
                  }}
                />
                {t("att.shareGeo")}
              </label>
            )}
          </div>
        </div>
        <div className="border-t border-ink-700 px-5 py-2 text-[11px] text-slate-500">{t("att.globalNote")}</div>
        {(error || notice) && (
          <div className="border-t border-ink-700 px-5 py-3 text-sm" role="status">
            {error ? <span className="text-rose-300">{error}</span> : <span className="text-emerald-300">{notice}</span>}
          </div>
        )}
      </section>

      {/* ── Devices ── */}
      <section className="panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-white">{t("att.devices")}</h2>
            <p className="text-xs text-slate-400">{t("att.devicesHint")}</p>
          </div>
          {support?.webauthn && enrolName === null && (
            <button className="btn-ghost" onClick={() => setEnrolName(defaultDeviceName())} disabled={busy}>
              ☝ {t("att.enrol")}
            </button>
          )}
        </div>
        {enrolName !== null && (
          <form
            className="mb-3 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void enrol();
            }}
          >
            <input className="input max-w-xs" value={enrolName} onChange={(e) => setEnrolName(e.target.value)} aria-label={t("att.deviceName")} placeholder={t("att.deviceName")} maxLength={80} autoFocus />
            <button className="btn-primary" disabled={busy}>{t("att.enrolNow")}</button>
            <button type="button" className="btn-ghost" onClick={() => setEnrolName(null)}>{t("att.cancel")}</button>
          </form>
        )}
        {credentials.length === 0 ? (
          <p className="text-sm text-slate-500">{t("att.noDevices")}</p>
        ) : (
          <ul className="divide-y divide-ink-700">
            {credentials.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-slate-200">{c.kind === "app" ? "📱" : "☝"} {c.deviceName}{c.kind === "app" && <span className="ms-2 text-xs text-slate-500">({t("att.appDevice")})</span>}</span>
                <span className="flex items-center gap-3 text-xs text-slate-500">
                  {c.lastUsedAt ? t("att.lastUsed", { d: f.day(c.lastUsedAt.slice(0, 10)) }) : t("att.neverUsed")}
                  <button className="text-rose-300 hover:underline" onClick={() => removeDevice(c.id)} disabled={busy}>{t("att.remove")}</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Personal history ── */}
      <section className="panel overflow-x-auto">
        <div className="px-5 pt-4">
          <h2 className="font-semibold text-white">{t("att.myHistory")}</h2>
          <p className="text-xs text-slate-400">{t("att.last30")}</p>
        </div>
        {data.history.length === 0 ? (
          <div className="p-5"><Empty>{t("att.noHistory")}</Empty></div>
        ) : (
          <table className="table-base mt-2">
            <thead>
              <tr>
                <th>{t("att.c.date")}</th>
                <th>{t("att.c.company")}</th>
                <th>{t("att.c.in")}</th>
                <th>{t("att.c.out")}</th>
                <th>{t("att.c.duration")}</th>
                <th>{t("att.c.method")}</th>
                <th>{t("att.c.status")}</th>
              </tr>
            </thead>
            <tbody>
              {data.history.map((l) => (
                <tr key={l.id}>
                  <td>{f.day(l.date)}</td>
                  <td><CompanyTag tag={l.company} /></td>
                  <td className="font-mono">{f.time(l.clockInAt)}</td>
                  <td className="font-mono">{f.time(l.clockOutAt)}</td>
                  <td className="font-mono">{f.dur(l.durationMinutes)}</td>
                  <td><MethodBadge method={l.method} /></td>
                  <td><StatusPill status={l.status} late={l.lateMinutes > 0} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {isAdmin && company && companyOf(company) && <AdminBoard company={company} rules={companyOf(company)!.rules} today={data.today} onRules={load} />}
    </div>
  );
}

// ───────────── company admin board ─────────────

function AdminBoard({ company, rules, today, onRules }: { company: string; rules: Rules; today: string; onRules: () => void }) {
  const { lang, t } = usePrefs();
  const f = useAttFormat();
  const base = `/api/c/${company}/attendance`;
  const [date, setDate] = useState(today);
  const [board, setBoard] = useState<{ rows: BoardRow[]; counts: Counts } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);

  useEffect(() => {
    apiFetch<{ rows: BoardRow[]; counts: Counts }>(`${base}/board?date=${date}`).then(setBoard, (e) => setError((e as Error).message));
  }, [base, date]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">{t("att.board")}</h2>
          <p className="text-xs text-slate-400">{t("att.boardHint")}</p>
        </div>
        <label className="text-xs text-slate-400">
          <span className="label">{t("att.c.date")}</span>
          <input type="date" className="input !w-auto" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
      </div>
      <ErrorNote error={error} />
      {board && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label={t("att.k.present")} value={`${board.counts.present}/${board.counts.members}`} />
            <Stat label={t("att.k.onShift")} value={board.counts.onShift} />
            <Stat label={t("att.k.late")} value={board.counts.late} accent={board.counts.late ? "rgb(var(--c-amber-300))" : undefined} />
            <Stat label={t("att.k.absent")} value={board.counts.absent} accent={board.counts.absent ? "rgb(var(--c-rose-300))" : undefined} />
            <Stat label={t("att.k.verified")} value={<span dir="ltr">{board.counts.biometric} ☝ · {board.counts.fallback} ⌁</span>} />
          </div>
          <div className="panel overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>{t("att.c.employee")}</th>
                  <th>{t("att.c.status")}</th>
                  <th>{t("att.c.where")}</th>
                  <th>{t("att.c.in")}</th>
                  <th>{t("att.c.out")}</th>
                  <th>{t("att.c.total")}</th>
                  <th>{t("att.c.method")}</th>
                </tr>
              </thead>
              <tbody>
                {board.rows.map((r) => (
                  <tr key={r.user.id}>
                    <td>
                      <div className="text-slate-100" dir="auto">{lang === "ar" && r.user.nameAr ? r.user.nameAr : r.user.name}</div>
                      <div className="text-[11px] text-slate-500">{r.user.email}</div>
                    </td>
                    <td><StatusPill status={r.status} late={r.late} />{r.overridden && <span className="ms-1"><Badge tone="violet">{t("att.s.override")}</Badge></span>}</td>
                    <td>{r.status === "ABSENT" ? <span className="text-slate-500">—</span> : <CompanyTag tag={r.workingAt} />}</td>
                    <td className="font-mono">{f.time(r.firstIn)}{r.lateMinutes > 0 && <span className="ms-1 text-[11px] text-amber-300">+{r.lateMinutes}′</span>}</td>
                    <td className="font-mono">{f.time(r.lastOut)}</td>
                    <td className="font-mono">{r.firstIn ? f.dur(r.totalMinutes) : "—"}</td>
                    <td><MethodBadge method={r.method} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="panel flex flex-wrap items-end gap-3 p-4">
        <div className="me-auto">
          <h3 className="font-semibold text-white">{t("att.export")}</h3>
          <p className="text-xs text-slate-400">{t("att.exportHint")}</p>
        </div>
        <label>
          <span className="label">{t("att.from")}</span>
          <input type="date" className="input !w-auto" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          <span className="label">{t("att.to")}</span>
          <input type="date" className="input !w-auto" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
        </label>
        <a className="btn-primary" href={`${base}/export?from=${from}&to=${to}`} download>
          ⇩ CSV
        </a>
      </div>

      <RulesForm company={company} rules={rules} onSaved={onRules} />
    </section>
  );
}

function RulesForm({ company, rules, onSaved }: { company: string; rules: Rules; onSaved: () => void }) {
  const { t } = usePrefs();
  const [form, setForm] = useState({
    workStartTime: rules.workStartTime,
    graceMinutes: String(rules.graceMinutes),
    requireBiometric: rules.requireBiometric,
    allowedGeoRadiusM: rules.allowedGeoRadiusM ? String(rules.allowedGeoRadiusM) : "",
    officeLat: rules.officeLat != null ? String(rules.officeLat) : "",
    officeLng: rules.officeLng != null ? String(rules.officeLng) : "",
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form, v: string | boolean) => setForm((s) => ({ ...s, [k]: v }));
  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/api/c/${company}/attendance/rules`, {
        method: "PUT",
        json: { workStartTime: form.workStartTime, graceMinutes: Number(form.graceMinutes), requireBiometric: form.requireBiometric, allowedGeoRadiusM: num(form.allowedGeoRadiusM), officeLat: num(form.officeLat), officeLng: num(form.officeLng) },
      });
      setMsg({ ok: true, text: t("att.rulesSaved") });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const useHere = () =>
    position(10_000).then((p) => (p ? setForm((s) => ({ ...s, officeLat: p.lat.toFixed(6), officeLng: p.lng.toFixed(6) })) : setMsg({ ok: false, text: t("att.geoRequired") })));

  return (
    <form
      className="panel space-y-4 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div>
        <h3 className="font-semibold text-white">{t("att.rules")}</h3>
        <p className="text-xs text-slate-400">{t("att.rulesHint")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label>
          <span className="label">{t("att.f.start")}</span>
          <input type="time" className="input" value={form.workStartTime} onChange={(e) => set("workStartTime", e.target.value)} required />
        </label>
        <label>
          <span className="label">{t("att.f.grace")}</span>
          <input type="number" min={0} max={240} className="input" value={form.graceMinutes} onChange={(e) => set("graceMinutes", e.target.value)} required />
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-200">
          <input type="checkbox" checked={form.requireBiometric} onChange={(e) => set("requireBiometric", e.target.checked)} />
          {t("att.f.requireBio")}
        </label>
        <label>
          <span className="label">{t("att.f.radius")}</span>
          <input type="number" min={10} className="input" value={form.allowedGeoRadiusM} onChange={(e) => set("allowedGeoRadiusM", e.target.value)} placeholder={t("att.f.radiusOff")} />
        </label>
        <label>
          <span className="label">{t("att.f.lat")}</span>
          <input inputMode="decimal" className="input font-mono" value={form.officeLat} onChange={(e) => set("officeLat", e.target.value)} dir="ltr" />
        </label>
        <label>
          <span className="label">{t("att.f.lng")}</span>
          <input inputMode="decimal" className="input font-mono" value={form.officeLng} onChange={(e) => set("officeLng", e.target.value)} dir="ltr" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={busy}>{t("att.save")}</button>
        <button type="button" className="btn-ghost" onClick={useHere}>{t("att.f.useHere")}</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-300" : "text-rose-300"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}
