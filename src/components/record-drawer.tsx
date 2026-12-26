"use client";
import Link from "next/link";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { FieldDef } from "@/lib/resources";
import { fieldLabel } from "@/lib/i18n";
import { date, dateTime, money } from "@/lib/format";
import { Badge, StatusBadge } from "./ui";
import { usePrefs } from "./prefs";
import { TasksBoard, type LinkField } from "./tasks-board";

/** Parent field that tasks use to point at a record of this resource. */
export const TASK_LINK: Record<string, LinkField> = { leads: "leadId", deals: "dealId", contacts: "contactId", contracts: "contractId", events: "eventId" };

const REF_HREF: Record<string, (company: string, id: string) => string> = {
  contacts: (c, id) => `/c/${c}/contacts/${id}`,
  leads: (c, id) => `/c/${c}/leads?open=${id}`,
  deals: (c, id) => `/c/${c}/pipeline?view=table&open=${id}`,
  contracts: (c, id) => `/c/${c}/contracts?open=${id}`,
  accounts: (c, id) => `/c/${c}/m/accounts?open=${id}`,
  events: (c, id) => `/c/${c}/m/events?open=${id}`,
};

/**
 * Slide-over record view: required fields first, then the remaining details, linked records and the
 * record's task / activity history (with quick-add), without leaving the list.
 */
export function RecordDrawer({
  open,
  onClose,
  company,
  resourceKey,
  fields,
  row,
  labels,
  title,
  selfId,
  canEdit,
  canCreateTasks,
  canUpdateTasks,
  canViewContracts,
  onEdit,
}: {
  open: boolean;
  onClose: () => void;
  company: string;
  resourceKey: string;
  fields: FieldDef[];
  row: Record<string, unknown> | null;
  labels: Record<string, Record<string, string>>;
  title: string;
  selfId: string;
  canEdit: boolean;
  canCreateTasks: boolean;
  canUpdateTasks: boolean;
  canViewContracts: boolean;
  onEdit: () => void;
}) {
  const { lang, t } = usePrefs();
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open || !row) return null;

  const visible = fields.filter((f) => !f.hidden);
  const required = visible.filter((f) => f.required && f.type !== "ref" && f.type !== "user");
  const refs = visible.filter((f) => (f.type === "ref" || f.type === "user") && row[f.name]);
  const rest = visible.filter((f) => !f.required && f.type !== "ref" && f.type !== "user");
  const statusField = visible.find((f) => f.name === "status");
  const link = TASK_LINK[resourceKey];

  function value(f: FieldDef) {
    const v = row![f.name];
    if (v === null || v === undefined || v === "") return <span className="text-slate-600">—</span>;
    switch (f.type) {
      case "select":
        return <StatusBadge value={v} />;
      case "money":
        return <span className="font-mono">{money(v, (row!.currency as string) ?? "EGP")}</span>;
      case "percent":
        return <span className="font-mono">{String(v)}%</span>;
      case "date":
        return <span className="font-mono text-xs">{date(v)}</span>;
      case "datetime":
        return <span className="font-mono text-xs">{dateTime(v)}</span>;
      case "boolean":
        return v ? "✓" : "—";
      case "url":
        return <a className="text-accent hover:underline" href={String(v)} target="_blank" rel="noreferrer noopener">{t("t.link")} ↗</a>;
      case "tags":
        return Array.isArray(v) ? <span className="flex flex-wrap gap-1">{v.map((x) => <Badge key={String(x)}>{String(x)}</Badge>)}</span> : "—";
      default:
        return <span dir="auto" className="whitespace-pre-wrap break-words">{String(v)}</span>;
    }
  }

  const Grid = ({ list }: { list: FieldDef[] }) => (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {list.map((f) => (
        <div key={f.name} className={f.type === "textarea" ? "sm:col-span-2" : ""}>
          <dt className="text-[11px] text-slate-500">{fieldLabel(lang, f.label)}{f.required && <span className="text-accent"> *</span>}</dt>
          <dd className="mt-0.5 text-sm text-slate-200">{value(f)}</dd>
        </div>
      ))}
    </dl>
  );

  if (typeof document === "undefined") return null;
  // Portal to <body>: glass ancestors must never become the containing block of this fixed drawer.
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="drawer absolute inset-y-0 end-0 flex w-full max-w-2xl flex-col rounded-s-tile border-s border-ink-600 bg-ink-900 shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-ink-700 px-6 py-4">
          <div className="min-w-0">
            <div className="kicker">{t("drawer.record")}</div>
            <h2 className="mt-1 truncate text-lg font-semibold text-white" dir="auto">{title}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              {statusField && <StatusBadge value={row[statusField.name]} />}
              {row.createdAt ? <span>{t("drawer.created")} {dateTime(row.createdAt)}</span> : null}
              {row.updatedAt ? <span>· {t("drawer.updated")} {dateTime(row.updatedAt)}</span> : null}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <button className="btn-ghost" onClick={onEdit}>{canEdit ? t("t.edit") : t("t.view")}</button>
            <button className="btn-ghost !px-2" onClick={onClose} aria-label={t("ui.close")}>✕</button>
          </div>
        </header>
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {required.length > 0 && (
            <section>
              <h3 className="kicker mb-3">{t("drawer.required")}</h3>
              <Grid list={required} />
            </section>
          )}
          {refs.length > 0 && (
            <section>
              <h3 className="kicker mb-3">{t("drawer.linked")}</h3>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {refs.map((f) => {
                  const id = String(row[f.name]);
                  const label = labels[f.name]?.[id] ?? "…";
                  const href = f.ref && REF_HREF[f.ref] ? REF_HREF[f.ref](company, id) : null;
                  return (
                    <li key={f.name} className="rounded-lg border border-ink-700 px-3 py-2">
                      <div className="text-[11px] text-slate-500">{fieldLabel(lang, f.label)}</div>
                      {href && label !== "🔒" ? (
                        <Link href={href} className="text-sm text-accent hover:underline" dir="auto">{label}</Link>
                      ) : (
                        <div className="text-sm text-slate-200" dir="auto">{label}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {rest.length > 0 && (
            <section>
              <h3 className="kicker mb-3">{t("drawer.details")}</h3>
              <Grid list={rest} />
            </section>
          )}
          {link && (
            <section>
              <h3 className="kicker mb-3">{t("drawer.activity")}</h3>
              <TasksBoard
                mode="company"
                company={company}
                selfId={selfId}
                canCreate={canCreateTasks}
                canUpdate={canUpdateTasks}
                canViewContracts={canViewContracts}
                link={{ field: link, id: String(row.id) }}
              />
            </section>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
