"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { usePrefs } from "./prefs";

/** Plan B KPI tile: a big pastel card with dark text. Links (and lifts on hover) when `href` is set. */
export function KpiTile({ label, value, hint, href, tint }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; tint: string }) {
  const body = (
    <>
      <span className="text-sm font-semibold opacity-75">{label}</span>
      <b className="text-[clamp(28px,4vw,38px)] font-bold leading-[1.1] tabular-nums" dir="ltr" style={{ textAlign: "start" }}>{value}</b>
      {hint && <span className="mt-auto text-[13px] opacity-75">{hint}</span>}
    </>
  );
  const style = { ["--tc" as string]: tint };
  return href ? (
    <Link href={href} className="kpi-tile" style={style}>{body}</Link>
  ) : (
    <div className="kpi-tile" style={style}>{body}</div>
  );
}

export type BarRow = { key: string; label: string; value: number; display: string; href?: string };

/** Glass panel of horizontal teal→blue bars; each bar links to the matching filtered list. */
export function BarPanel({ title, rows, empty, children }: { title: string; rows: BarRow[]; empty: string; children?: ReactNode }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="panel p-5">
      <h3 className="mb-3 text-[17px] font-bold text-white">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <div className="space-y-1">
          {rows.map((r) => {
            const inner = (
              <>
                <em className="truncate not-italic text-slate-300">{r.label}</em>
                <span className="block"><i className="bar-fill" style={{ width: `${(r.value / max) * 100}%` }} /></span>
                <b className="text-end text-[13px] font-semibold tabular-nums text-slate-300">{r.display}</b>
              </>
            );
            return r.href ? (
              <Link key={r.key} href={r.href} className="bar-row">{inner}</Link>
            ) : (
              <div key={r.key} className="bar-row">{inner}</div>
            );
          })}
        </div>
      )}
      {children}
    </section>
  );
}

/** Right-hand column on the dashboard: my open tasks, and recent changes for admins. */
export function ActivityFeed({ company, upcoming, audit }: { company: string; upcoming: { id: string; subject: string; dueAt: string | null }[]; audit: { id: string; action: string; entity: string; actorName: string | null; createdAt: string }[] | null }) {
  const { lang, t } = usePrefs();
  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="space-y-6">
      <h2 className="text-[17px] font-bold text-white">{t("feed.title")}</h2>
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-400">{t("feed.mine")}</h3>
        {upcoming.length === 0 ? (
          <p className="text-sm text-slate-500">{t("feed.noTasks")}</p>
        ) : (
          <ul className="space-y-1.5">
            {upcoming.map((a) => (
              <li key={a.id}>
                <Link href={`/c/${company}/tasks`} className="block rounded-[10px] bg-white/[0.04] px-3 py-2 hover:bg-white/[0.08]">
                  <span className="block truncate text-sm text-slate-200" dir="auto">{a.subject}</span>
                  <span className={`text-xs ${a.dueAt && new Date(a.dueAt) < new Date() ? "text-rose-300" : "text-slate-500"}`}>{a.dueAt ? fmt(a.dueAt) : t("feed.noDate")}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {audit && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-400">{t("feed.recent")}</h3>
          {audit.length === 0 ? (
            <p className="text-sm text-slate-500">{t("feed.noChanges")}</p>
          ) : (
            <ul className="space-y-2 border-s border-white/10 ps-3">
              {audit.map((r) => (
                <li key={r.id} className="text-sm">
                  <span className="text-slate-200">{r.actorName ?? "—"}</span> <span className="text-slate-400">{r.action} · {r.entity}</span>
                  <div className="text-xs text-slate-500">{fmt(r.createdAt)}</div>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/c/${company}/audit`} className="mt-2 inline-block text-xs text-accent hover:underline">{t("notif.audit")}</Link>
        </section>
      )}
    </div>
  );
}
