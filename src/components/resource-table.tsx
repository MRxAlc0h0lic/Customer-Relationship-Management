"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { filtersFromParams } from "@/lib/list-filters";
import { RecordDrawer } from "./record-drawer";
import { apiFetch } from "@/lib/api-client";
import type { FieldDef } from "@/lib/resources";
import { date, dateTime, money } from "@/lib/format";
import { RecordForm, invalidateOptions, type CustomFieldLite } from "./record-form";
import { Badge, Empty, ErrorNote, Modal, StatusBadge } from "./ui";
import { usePrefs } from "./prefs";
import { fieldLabel, statusLabel, type T } from "@/lib/i18n";
import { RESOURCES } from "@/lib/resources";
import { CompanyLogoLoader } from "./company-logo-loader";

export interface TablePerms {
  create: boolean;
  update: boolean;
  delete: boolean;
  approve?: boolean;
  isFounder: boolean;
  isAdmin: boolean;
  export?: boolean;
}

interface ListResponse {
  rows: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
  labels: Record<string, Record<string, string>>;
  nextCursor?: string | null;
}

/** Large-dataset mode: fixed row height lets the table render only the rows in view. */
const ROW_H = 44;
const VIEW_H = 640;
const OVERSCAN = 12;

export function ResourceTable({
  company,
  resourceKey,
  endpoint,
  fields,
  customFields = [],
  singular,
  perms,
  freezable,
  initialFilters = {},
  hideTitle,
  scaleTier = "STANDARD",
  selfId = "",
  canViewContracts = false,
  taskPerms = { create: false, update: false },
}: {
  company: string;
  resourceKey: string;
  endpoint: string;
  fields: FieldDef[];
  customFields?: CustomFieldLite[];
  singular: string;
  perms: TablePerms;
  freezable?: boolean;
  initialFilters?: Record<string, string>;
  hideTitle?: boolean;
  /** LARGE_DB: keyset-paginated infinite scroll with a virtualized body instead of numbered pages. */
  scaleTier?: string;
  selfId?: string;
  canViewContracts?: boolean;
  taskPerms?: { create: boolean; update: boolean };
}) {
  const large = scaleTier === "LARGE_DB";
  const { lang, t } = usePrefs();
  const what = lang === "ar" ? (RESOURCES[resourceKey]?.labelAr ?? fieldLabel(lang, singular)) : singular.toLowerCase();
  const [data, setData] = useState<ListResponse | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const params = useSearchParams();
  // Deep links from dashboard tiles/bars: ?f.<field>=<value> pre-fills select and user filters.
  const [filters, setFilters] = useState<Record<string, string>>(() => ({
    ...initialFilters,
    ...filtersFromParams(params, fields.filter((f) => f.type === "select" || f.type === "user").map((f) => f.name)),
  }));
  const [showDeleted, setShowDeleted] = useState(false);
  const [range, setRange] = useState({ from: "", to: "" });
  const [scrollTop, setScrollTop] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const loadSeq = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [creating, setCreating] = useState(false);
  const [dialog, setDialog] = useState<{ kind: "terminate" | "renew" | "convert"; row: Record<string, unknown> } | null>(null);

  const columns = useMemo(() => fields.filter((f) => f.list), [fields]);
  const [drawer, setDrawer] = useState<{ row: Record<string, unknown>; labels: Record<string, Record<string, string>> } | null>(null);
  const [dense, setDense] = useState(false);
  const viewsKey = `cp_views:${company}:${resourceKey}`;
  const [views, setViews] = useState<{ name: string; filters: Record<string, string>; q: string }[]>([]);
  const [naming, setNaming] = useState<string | null>(null);
  const ownerField = useMemo(() => fields.find((f) => f.type === "user" && ["ownerId", "assigneeId", "accountManagerId", "leadOwnerId"].includes(f.name)) ?? fields.find((f) => f.type === "user"), [fields]);

  useEffect(() => {
    try {
      setDense(localStorage.getItem("cp_density") === "compact");
      setViews(JSON.parse(localStorage.getItem(viewsKey) ?? "[]"));
    } catch {
      /* ignore unreadable storage */
    }
  }, [viewsKey]);
  const saveViews = (v: typeof views) => {
    setViews(v);
    try {
      localStorage.setItem(viewsKey, JSON.stringify(v));
    } catch {
      /* storage full or disabled */
    }
  };
  const toggleDense = () => {
    setDense((d) => {
      try {
        localStorage.setItem("cp_density", d ? "comfortable" : "compact");
      } catch {
        /* ignore */
      }
      return !d;
    });
  };

  // Deep links: ?open=<id> opens the record drawer, ?new=1 opens the create form (top-bar quick-create).
  useEffect(() => {
    const id = params.get("open");
    if (id && resourceKey !== "contacts") {
      apiFetch<{ row: Record<string, unknown>; labels: Record<string, Record<string, string>> }>(`${endpoint}/${id}`)
        .then((r) => setDrawer(r))
        .catch(() => undefined);
    }
    if (params.get("new") === "1" && perms.create) setCreating(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, endpoint, resourceKey]);
  const filterField = useMemo(() => fields.find((f) => f.type === "select" && f.list && !f.readOnly) ?? fields.find((f) => f.type === "select" && f.list), [fields]);

  const query = useCallback(() => {
    const sp = new URLSearchParams(large ? { pageSize: "200" } : { page: String(page), pageSize: "50" });
    if (q) sp.set("q", q);
    if (showDeleted) sp.set("deleted", "1");
    if (range.from) sp.set("from", range.from);
    if (range.to) sp.set("to", range.to);
    for (const [k, v] of Object.entries(filters)) if (v) sp.set(`f.${k}`, v);
    return sp;
  }, [large, page, q, showDeleted, range, filters]);

  const load = useCallback(async () => {
    setError(null);
    const seq = ++loadSeq.current;
    try {
      const res = await apiFetch<ListResponse>(`${endpoint}?${query()}`);
      if (seq !== loadSeq.current) return; // a newer search already replaced this one
      setData(res);
      if (large) {
        setScrollTop(0);
        if (scroller.current) scroller.current.scrollTop = 0;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("f.failed"));
    }
  }, [endpoint, query, large]);

  /** Fetch the next keyset page (no COUNT) and append it. */
  const loadMore = useCallback(async () => {
    if (!data?.nextCursor || loadingMore) return;
    setLoadingMore(true);
    const seq = loadSeq.current;
    try {
      const sp = query();
      sp.set("cursor", data.nextCursor);
      sp.set("count", "0");
      const res = await apiFetch<ListResponse>(`${endpoint}?${sp}`);
      if (seq !== loadSeq.current) return;
      setData((d) => {
        if (!d) return res;
        const labels = { ...d.labels };
        for (const [k, v] of Object.entries(res.labels)) labels[k] = { ...(labels[k] ?? {}), ...v };
        return { ...d, rows: [...d.rows, ...res.rows], labels, nextCursor: res.nextCursor };
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("f.failed"));
    } finally {
      setLoadingMore(false);
    }
  }, [data, endpoint, loadingMore, query]);

  function onScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    setScrollTop(el.scrollTop);
    if (el.scrollTop + el.clientHeight > el.scrollHeight - ROW_H * 40) void loadMore();
  }

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      invalidateOptions();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("f.failed"));
    }
  }

  const item = (id: unknown) => `${endpoint}/${id}`;

  function cell(f: FieldDef, row: Record<string, unknown>) {
    const v = row[f.name];
    if ((f.type === "ref" || f.type === "user") && v) {
      const label = data?.labels?.[f.name]?.[v as string] ?? "…";
      if (f.ref === "contacts") return <Link className="text-accent hover:underline" href={`/c/${company}/contacts/${v}`}>{label}</Link>;
      return <span dir="auto">{label}</span>;
    }
    switch (f.type) {
      case "select":
        return <StatusBadge value={v} />;
      case "money":
        return <span className="font-mono">{v === null || v === undefined ? "—" : money(v, (row.currency as string) ?? "EGP")}</span>;
      case "percent":
        return <span className="font-mono">{v === null || v === undefined ? "—" : `${v}%`}</span>;
      case "date":
        return <span className="font-mono text-xs">{date(v)}</span>;
      case "datetime":
        return <span className="font-mono text-xs">{dateTime(v)}</span>;
      case "boolean":
        return v ? <span className="text-emerald-300">✓</span> : <span className="text-slate-600">—</span>;
      case "url":
        return v ? <a className="text-accent hover:underline" href={String(v)} target="_blank" rel="noreferrer noopener">{t("t.link")} ↗</a> : "—";
      case "tags":
        return Array.isArray(v) ? <div className="flex flex-wrap gap-1">{v.map((t) => <Badge key={String(t)}>{String(t)}</Badge>)}</div> : "—";
      default:
        return <span dir="auto" className={large ? "block max-w-[280px] truncate" : "line-clamp-2"}>{v === null || v === undefined || v === "" ? "—" : String(v)}</span>;
    }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const count = data?.rows.length ?? 0;
  const win = large
    ? (() => {
        const start = Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
        const end = Math.min(count, Math.ceil((scrollTop + VIEW_H) / ROW_H) + OVERSCAN);
        return { start, end, top: start * ROW_H, bottom: Math.max(0, (count - end) * ROW_H) };
      })()
    : { start: 0, end: count, top: 0, bottom: 0 };

  return (
    <div className="space-y-3">
      <div className="filter-box flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder={t("t.search")} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label={t("t.searchAria")} />
        {filterField && (filterField.options?.length ?? 0) > 7 && (
          <select className="input max-w-[180px]" value={filters[filterField.name] ?? ""} onChange={(e) => { setFilters((p) => ({ ...p, [filterField.name]: e.target.value })); setPage(1); }} aria-label={fieldLabel(lang, filterField.label)}>
            <option value="">{t("t.all", { field: fieldLabel(lang, filterField.label) })}</option>
            {filterField.options?.map((o) => <option key={o} value={o}>{statusLabel(lang, o)}</option>)}
          </select>
        )}
        <div className="ms-auto flex items-center gap-1">
          <div className="seg" role="group" aria-label={t("list.density")}>
            <button className="seg-opt" aria-pressed={!dense} onClick={() => dense && toggleDense()} title={t("list.comfortable")}>☰</button>
            <button className="seg-opt" aria-pressed={dense} onClick={() => !dense && toggleDense()} title={t("list.compact")}>≡</button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {ownerField && selfId && (
          <button
            className="chip"
            aria-pressed={filters[ownerField.name] === selfId}
            onClick={() => { setFilters((p) => ({ ...p, [ownerField.name]: p[ownerField.name] === selfId ? "" : selfId })); setPage(1); }}
          >
            {t("list.mine")}
          </button>
        )}
        {filterField && (filterField.options?.length ?? 0) <= 7 && (
          <>
            <button className="chip" aria-pressed={!filters[filterField.name]} onClick={() => { setFilters((p) => ({ ...p, [filterField.name]: "" })); setPage(1); }}>
              {t("t.all", { field: fieldLabel(lang, filterField.label) })}
            </button>
            {filterField.options?.map((o) => (
              <button key={o} className="chip" aria-pressed={filters[filterField.name] === o} onClick={() => { setFilters((p) => ({ ...p, [filterField.name]: o })); setPage(1); }}>
                {statusLabel(lang, o)}
              </button>
            ))}
          </>
        )}
        {views.map((v) => (
          <span key={v.name} className="chip !pe-1" data-view>
            <button onClick={() => { setFilters(v.filters); setQ(v.q); setPage(1); }} title={t("list.applyView")}>★ {v.name}</button>
            <button className="ms-1 rounded px-1 text-slate-500 hover:text-rose-300" onClick={() => saveViews(views.filter((x) => x.name !== v.name))} aria-label={t("list.removeView", { name: v.name })}>×</button>
          </span>
        ))}
        {naming === null ? (
          <button className="chip !border-dashed" onClick={() => setNaming("")}>+ {t("list.saveView")}</button>
        ) : (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const name = naming.trim();
              if (name) saveViews([...views.filter((x) => x.name !== name), { name, filters, q }]);
              setNaming(null);
            }}
          >
            <input className="input !h-7 !w-40 !py-0 text-xs" autoFocus placeholder={t("list.viewName")} value={naming} onChange={(e) => setNaming(e.target.value)} />
            <button className="btn-ghost !py-0.5 text-xs">{t("f.save")}</button>
            <button type="button" className="text-xs text-slate-500" onClick={() => setNaming(null)}>✕</button>
          </form>
        )}
      </div>

      <div className="filter-box flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-xs text-slate-400">
          {t("t.created")}
          <input type="date" className="input !w-auto !py-1" value={range.from} onChange={(e) => { setRange((r) => ({ ...r, from: e.target.value })); setPage(1); }} aria-label={t("t.from")} />
          –
          <input type="date" className="input !w-auto !py-1" value={range.to} onChange={(e) => { setRange((r) => ({ ...r, to: e.target.value })); setPage(1); }} aria-label={t("t.to")} />
        </label>
        {perms.isAdmin && resourceKey !== "contacts" && (
          <label className="flex items-center gap-1.5 text-xs text-slate-400">
            <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> {t("t.showDeleted")}
          </label>
        )}
        <div className="ms-auto flex gap-2">
          {perms.export && (
            <>
              <a className="btn-ghost" href={`/api/c/${company}/export/${resourceKey}?format=csv`}>{t("t.exportCsv")}</a>
              <a className="btn-ghost" href={`/api/c/${company}/export/${resourceKey}?format=xlsx`}>{t("t.excel")}</a>
            </>
          )}
          {perms.create && <button className="btn-primary" onClick={() => setCreating(true)}>+ {t("t.new")}</button>}
        </div>
      </div>

      <ErrorNote error={error} />

      <div
        ref={scroller}
        className="ledger-wrap overflow-x-auto"
        style={large ? { maxHeight: VIEW_H, overflowY: "auto" } : undefined}
        onScroll={large ? onScroll : undefined}
      >
        {!data ? (
          <CompanyLogoLoader label={t("t.loading")} />
        ) : data.rows.length === 0 ? (
          <div className="p-4"><Empty>{t("t.empty")}</Empty></div>
        ) : (
          <table className={`table-base ${dense ? "table-dense" : ""}`}>
            <thead className={large ? "sticky top-0 z-10 bg-ink-900" : undefined}>
              <tr>
                {columns.map((c) => <th key={c.name}>{fieldLabel(lang, c.label)}</th>)}
                <th className="text-end">{t("t.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {win.top > 0 && <tr aria-hidden style={{ height: win.top }} />}
              {data.rows.slice(win.start, win.end).map((row) => (
                <tr key={row.id as string} aria-selected={drawer?.row.id === row.id ? true : undefined} className={`${row.deletedAt ? "opacity-50" : ""} ${large ? "whitespace-nowrap" : ""}`} style={large ? { height: ROW_H } : undefined}>
                  {columns.map((c, i) =>
                    i === 0 && !row.deletedAt ? (
                      <td key={c.name}>
                        <button className="text-start font-medium text-white hover:text-accent" onClick={() => setDrawer({ row, labels: data.labels })}>{cell(c, row)}</button>
                      </td>
                    ) : (
                      <td key={c.name}>{cell(c, row)}</td>
                    ),
                  )}
                  <td className="whitespace-nowrap text-end">
                    <div className="flex justify-end gap-1">
                      {!!row.isFrozen && <Badge tone="amber">{t("t.frozen")}</Badge>}
                      {row.deletedAt ? (
                        perms.isAdmin && <button className="btn-ghost !py-0.5 text-xs" onClick={() => act(() => apiFetch(`${item(row.id)}/restore`, { method: "POST" }))}>{t("t.restore")}</button>
                      ) : (
                        <>
                          <RowExtras t={t} company={company} resourceKey={resourceKey} row={row} perms={perms} act={act} item={item} open={(kind) => setDialog({ kind, row })} />
                          {resourceKey === "contacts" && <Link className="btn-ghost !py-0.5 text-xs" href={`/c/${company}/contacts/${row.id}`}>{t("t.graph")}</Link>}
                          <button className="btn-ghost !py-0.5 text-xs" onClick={() => setEditing(row)}>{perms.update ? t("t.edit") : t("t.view")}</button>
                          {freezable && perms.isFounder && (
                            <button className="btn-ghost !py-0.5 text-xs" onClick={() => act(() => apiFetch(`/api/c/${company}/r/${resourceKey}/${row.id}/freeze`, { method: "POST", json: { frozen: !row.isFrozen } }))}>
                              {row.isFrozen ? t("t.unfreeze") : t("t.freeze")}
                            </button>
                          )}
                          {perms.delete && (
                            <button
                              className="btn-danger !py-0.5 text-xs"
                              onClick={() => confirmAndRun(t("t.confirmDelete"), () => act(() => apiFetch(item(row.id), { method: "DELETE" })))}
                            >
                              {t("t.delete")}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {win.bottom > 0 && <tr aria-hidden style={{ height: win.bottom }} />}
            </tbody>
          </table>
        )}
      </div>

      {large && data && data.rows.length > 0 && (
        <div className="flex items-center justify-end gap-3 text-xs text-slate-400" role="status">
          <span>
            {t("t.showing", { n: data.rows.length.toLocaleString() })}
            {data.total >= 0 ? t("t.of", { n: data.total.toLocaleString() }) : ""} {t("t.largeMode")}
          </span>
          {data.nextCursor && (
            <button className="btn-ghost !py-0.5" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? t("t.loading") : t("t.loadMore")}</button>
          )}
        </div>
      )}

      {!large && data && data.total > data.pageSize && (
        <div className="flex items-center justify-end gap-2 text-xs text-slate-400">
          <span>{t("t.records", { n: data.total })}</span>
          <button className="btn-ghost !py-0.5" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t("t.prev")}</button>
          <span>{page} / {totalPages}</span>
          <button className="btn-ghost !py-0.5" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>{t("t.next")}</button>
        </div>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title={t("t.newTitle", { what })} wide>
        <RecordForm
          company={company}
          fields={fields}
          customFields={customFields}
          submitLabel={t("f.create")}
          onSubmit={async (d) => {
            await apiFetch(endpoint, { method: "POST", json: d });
            setCreating(false);
            invalidateOptions();
            await load();
          }}
        />
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={t(perms.update ? "t.editTitle" : "t.viewTitle", { what })} wide>
        {editing && (
          <RecordForm
            key={editing.id as string}
            company={company}
            fields={fields}
            customFields={customFields}
            initial={editing}
            readOnly={!perms.update || (!!editing.isFrozen && !perms.isFounder)}
            onSubmit={async (d) => {
              await apiFetch(item(editing.id), { method: "PATCH", json: d });
              setEditing(null);
              invalidateOptions();
              await load();
            }}
          />
        )}
      </Modal>

      <RecordDrawer
        open={!!drawer}
        onClose={() => setDrawer(null)}
        company={company}
        resourceKey={resourceKey}
        fields={fields}
        row={drawer?.row ?? null}
        labels={drawer?.labels ?? {}}
        title={drawer ? String(drawer.row[columns[0]?.name ?? "id"] ?? "") || String(drawer.row.name ?? drawer.row.title ?? "") : ""}
        selfId={selfId}
        canEdit={perms.update}
        canCreateTasks={taskPerms.create}
        canUpdateTasks={taskPerms.update}
        canViewContracts={canViewContracts}
        onEdit={() => { if (drawer) { setEditing(drawer.row); setDrawer(null); } }}
      />

      <ActionDialog t={t} company={company} dialog={dialog} close={() => setDialog(null)} act={act} />
    </div>
  );
}

function confirmAndRun(message: string, fn: () => void) {
  // Native confirm keeps destructive actions explicit without extra UI state.
  if (window.confirm(message)) fn();
}

function RowExtras({
  t,
  company,
  resourceKey,
  row,
  perms,
  act,
  item,
  open,
}: {
  t: T;
  company: string;
  resourceKey: string;
  row: Record<string, unknown>;
  perms: TablePerms;
  act: (fn: () => Promise<unknown>) => Promise<void>;
  item: (id: unknown) => string;
  open: (kind: "terminate" | "renew" | "convert") => void;
}) {
  const btn = "btn-ghost !py-0.5 text-xs";
  const patch = (json: Record<string, unknown>) => act(() => apiFetch(item(row.id), { method: "PATCH", json }));
  switch (resourceKey) {
    case "leads":
      return perms.create && row.status !== "CONVERTED" ? <button className={btn} onClick={() => open("convert")}>{t("t.convert")}</button> : null;
    case "activities":
      return perms.update && row.status === "OPEN" ? <button className={btn} onClick={() => patch({ status: "DONE" })}>{t("t.markDone")}</button> : null;
    case "checklist":
      return perms.update ? <button className={btn} onClick={() => patch({ done: !row.done })}>{row.done ? t("t.reopen") : t("t.done")}</button> : null;
    case "attendees":
      return perms.update && !row.checkedInAt ? <button className={btn} onClick={() => patch({ checkedInAt: new Date().toISOString() })}>{t("t.checkIn")}</button> : null;
    case "pr-campaigns":
    case "pr-pitches":
      return perms.approve ? (
        <>
          {row.approvalStatus !== "APPROVED" && <button className={btn} onClick={() => act(() => apiFetch(`/api/c/${company}/r/${resourceKey}/${row.id}/approve`, { method: "POST", json: { status: "APPROVED" } }))}>{t("t.approve")}</button>}
          {row.approvalStatus !== "REJECTED" && <button className={btn} onClick={() => act(() => apiFetch(`/api/c/${company}/r/${resourceKey}/${row.id}/approve`, { method: "POST", json: { status: "REJECTED" } }))}>{t("t.reject")}</button>}
        </>
      ) : null;
    case "contracts":
      return perms.isFounder && row.status !== "TERMINATED" ? (
        <>
          <button className={btn} onClick={() => open("renew")}>{t("t.renew")}</button>
          <button className="btn-danger !py-0.5 text-xs" onClick={() => open("terminate")}>{t("t.terminate")}</button>
        </>
      ) : null;
    default:
      return null;
  }
}

function ActionDialog({
  t,
  company,
  dialog,
  close,
  act,
}: {
  t: T;
  company: string;
  dialog: { kind: "terminate" | "renew" | "convert"; row: Record<string, unknown> } | null;
  close: () => void;
  act: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  useEffect(() => {
    setA("");
    setB("");
  }, [dialog]);
  if (!dialog) return null;
  const id = dialog.row.id as string;
  const titles = { terminate: t("t.terminateTitle"), renew: t("t.renewTitle"), convert: t("t.convertTitle") };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!dialog) return;
    if (dialog.kind === "terminate") await act(() => apiFetch(`/api/c/${company}/contracts/${id}/terminate`, { method: "POST", json: { reason: a, effectiveDate: b || undefined } }));
    if (dialog.kind === "renew") await act(() => apiFetch(`/api/c/${company}/contracts/${id}/renew`, { method: "POST", json: { newEndDate: a, newRenewalDate: b || undefined } }));
    if (dialog.kind === "convert") await act(() => apiFetch(`/api/c/${company}/leads/${id}/convert`, { method: "POST", json: { value: a ? Number(a) : undefined } }));
    close();
  }
  return (
    <Modal open onClose={close} title={titles[dialog.kind]}>
      <form onSubmit={submit} className="space-y-4">
        <div className="text-sm text-slate-300" dir="auto">{String(dialog.row.title ?? dialog.row.name ?? "")}</div>
        {dialog.kind === "terminate" && (
          <>
            <div><label className="label">{t("t.reason")}</label><textarea className="input" required minLength={3} value={a} onChange={(e) => setA(e.target.value)} /></div>
            <div><label className="label">{t("t.effective")}</label><input className="input" type="date" value={b} onChange={(e) => setB(e.target.value)} /></div>
          </>
        )}
        {dialog.kind === "renew" && (
          <>
            <div><label className="label">{t("t.newEnd")}</label><input className="input" type="date" required value={a} onChange={(e) => setA(e.target.value)} /></div>
            <div><label className="label">{t("t.nextRenewal")}</label><input className="input" type="date" value={b} onChange={(e) => setB(e.target.value)} /></div>
          </>
        )}
        {dialog.kind === "convert" && (
          <div><label className="label">{t("t.dealValue")}</label><input className="input" type="number" min={0} value={a} onChange={(e) => setA(e.target.value)} /></div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={close}>{t("t.cancel")}</button>
          <button className={dialog.kind === "terminate" ? "btn-danger" : "btn-primary"}>{titles[dialog.kind]}</button>
        </div>
      </form>
    </Modal>
  );
}
