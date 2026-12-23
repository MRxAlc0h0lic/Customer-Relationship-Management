"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import type { FieldDef } from "@/lib/resources";
import { date, dateTime, money } from "@/lib/format";
import { RecordForm, invalidateOptions, type CustomFieldLite } from "./record-form";
import { Badge, Empty, ErrorNote, Modal, StatusBadge } from "./ui";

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
}) {
  const large = scaleTier === "LARGE_DB";
  const [data, setData] = useState<ListResponse | null>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Record<string, string>>(initialFilters);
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
      setError(e instanceof Error ? e.message : "Failed to load");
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
      setError(e instanceof Error ? e.message : "Failed to load more");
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
      setError(e instanceof Error ? e.message : "Action failed");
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
        return v ? <a className="text-accent hover:underline" href={String(v)} target="_blank" rel="noreferrer noopener">link ↗</a> : "—";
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
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder={`Search ${singular.toLowerCase()}s…`} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search" />
        {filterField && (
          <select className="input max-w-[180px]" value={filters[filterField.name] ?? ""} onChange={(e) => { setFilters((p) => ({ ...p, [filterField.name]: e.target.value })); setPage(1); }} aria-label={`Filter by ${filterField.label}`}>
            <option value="">All {filterField.label.toLowerCase()}</option>
            {filterField.options?.map((o) => <option key={o} value={o}>{o.replace(/_/g, " ")}</option>)}
          </select>
        )}
        <label className="flex items-center gap-1 text-xs text-slate-400">
          created
          <input type="date" className="input !w-auto !py-1" value={range.from} onChange={(e) => { setRange((r) => ({ ...r, from: e.target.value })); setPage(1); }} aria-label="Created from" />
          –
          <input type="date" className="input !w-auto !py-1" value={range.to} onChange={(e) => { setRange((r) => ({ ...r, to: e.target.value })); setPage(1); }} aria-label="Created to" />
        </label>
        {perms.isAdmin && resourceKey !== "contacts" && (
          <label className="flex items-center gap-1.5 text-xs text-slate-400">
            <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> show deleted
          </label>
        )}
        <div className="ml-auto flex gap-2">
          {perms.export && (
            <>
              <a className="btn-ghost" href={`/api/c/${company}/export/${resourceKey}?format=csv`}>Export CSV</a>
              <a className="btn-ghost" href={`/api/c/${company}/export/${resourceKey}?format=xlsx`}>Excel</a>
            </>
          )}
          {perms.create && <button className="btn-primary" onClick={() => setCreating(true)}>+ New {hideTitle ? "" : singular.toLowerCase()}</button>}
        </div>
      </div>

      <ErrorNote error={error} />

      <div
        ref={scroller}
        className="panel overflow-x-auto"
        style={large ? { maxHeight: VIEW_H, overflowY: "auto" } : undefined}
        onScroll={large ? onScroll : undefined}
      >
        {!data ? (
          <div className="p-6 text-sm text-slate-500">Loading…</div>
        ) : data.rows.length === 0 ? (
          <div className="p-4"><Empty>No {singular.toLowerCase()}s yet.</Empty></div>
        ) : (
          <table className="table-base">
            <thead className={large ? "sticky top-0 z-10 bg-ink-900" : undefined}>
              <tr>
                {columns.map((c) => <th key={c.name}>{c.label}</th>)}
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {win.top > 0 && <tr aria-hidden style={{ height: win.top }} />}
              {data.rows.slice(win.start, win.end).map((row) => (
                <tr key={row.id as string} className={`${row.deletedAt ? "opacity-50" : ""} ${large ? "whitespace-nowrap" : ""}`} style={large ? { height: ROW_H } : undefined}>
                  {columns.map((c) => <td key={c.name}>{cell(c, row)}</td>)}
                  <td className="whitespace-nowrap text-right">
                    <div className="flex justify-end gap-1">
                      {!!row.isFrozen && <Badge tone="amber">frozen</Badge>}
                      {row.deletedAt ? (
                        perms.isAdmin && <button className="btn-ghost !py-0.5 text-xs" onClick={() => act(() => apiFetch(`${item(row.id)}/restore`, { method: "POST" }))}>Restore</button>
                      ) : (
                        <>
                          <RowExtras company={company} resourceKey={resourceKey} row={row} perms={perms} act={act} item={item} open={(kind) => setDialog({ kind, row })} />
                          {resourceKey === "contacts" && <Link className="btn-ghost !py-0.5 text-xs" href={`/c/${company}/contacts/${row.id}`}>Graph</Link>}
                          <button className="btn-ghost !py-0.5 text-xs" onClick={() => setEditing(row)}>{perms.update ? "Edit" : "View"}</button>
                          {freezable && perms.isFounder && (
                            <button className="btn-ghost !py-0.5 text-xs" onClick={() => act(() => apiFetch(`/api/c/${company}/r/${resourceKey}/${row.id}/freeze`, { method: "POST", json: { frozen: !row.isFrozen } }))}>
                              {row.isFrozen ? "Unfreeze" : "Freeze"}
                            </button>
                          )}
                          {perms.delete && (
                            <button
                              className="btn-danger !py-0.5 text-xs"
                              onClick={() => confirmAndRun(`Delete this ${singular.toLowerCase()}? It can be restored by an admin.`, () => act(() => apiFetch(item(row.id), { method: "DELETE" })))}
                            >
                              Delete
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
            Showing {data.rows.length.toLocaleString()}
            {data.total >= 0 ? ` of ${data.total.toLocaleString()}` : ""} records · large-database mode (keyset pages, virtualized rows)
          </span>
          {data.nextCursor && (
            <button className="btn-ghost !py-0.5" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "Loading…" : "Load more"}</button>
          )}
        </div>
      )}

      {!large && data && data.total > data.pageSize && (
        <div className="flex items-center justify-end gap-2 text-xs text-slate-400">
          <span>{data.total} records</span>
          <button className="btn-ghost !py-0.5" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
          <span>{page} / {totalPages}</span>
          <button className="btn-ghost !py-0.5" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title={`New ${singular.toLowerCase()}`} wide>
        <RecordForm
          company={company}
          fields={fields}
          customFields={customFields}
          submitLabel="Create"
          onSubmit={async (d) => {
            await apiFetch(endpoint, { method: "POST", json: d });
            setCreating(false);
            invalidateOptions();
            await load();
          }}
        />
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={`${perms.update ? "Edit" : "View"} ${singular.toLowerCase()}`} wide>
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

      <ActionDialog company={company} dialog={dialog} close={() => setDialog(null)} act={act} />
    </div>
  );
}

function confirmAndRun(message: string, fn: () => void) {
  // Native confirm keeps destructive actions explicit without extra UI state.
  if (window.confirm(message)) fn();
}

function RowExtras({
  company,
  resourceKey,
  row,
  perms,
  act,
  item,
  open,
}: {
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
      return perms.create && row.status !== "CONVERTED" ? <button className={btn} onClick={() => open("convert")}>Convert → deal</button> : null;
    case "activities":
      return perms.update && row.status === "OPEN" ? <button className={btn} onClick={() => patch({ status: "DONE" })}>Mark done</button> : null;
    case "checklist":
      return perms.update ? <button className={btn} onClick={() => patch({ done: !row.done })}>{row.done ? "Reopen" : "Done"}</button> : null;
    case "attendees":
      return perms.update && !row.checkedInAt ? <button className={btn} onClick={() => patch({ checkedInAt: new Date().toISOString() })}>Check in</button> : null;
    case "pr-campaigns":
    case "pr-pitches":
      return perms.approve ? (
        <>
          {row.approvalStatus !== "APPROVED" && <button className={btn} onClick={() => act(() => apiFetch(`/api/c/${company}/r/${resourceKey}/${row.id}/approve`, { method: "POST", json: { status: "APPROVED" } }))}>Approve</button>}
          {row.approvalStatus !== "REJECTED" && <button className={btn} onClick={() => act(() => apiFetch(`/api/c/${company}/r/${resourceKey}/${row.id}/approve`, { method: "POST", json: { status: "REJECTED" } }))}>Reject</button>}
        </>
      ) : null;
    case "contracts":
      return perms.isFounder && row.status !== "TERMINATED" ? (
        <>
          <button className={btn} onClick={() => open("renew")}>Renew</button>
          <button className="btn-danger !py-0.5 text-xs" onClick={() => open("terminate")}>Terminate</button>
        </>
      ) : null;
    default:
      return null;
  }
}

function ActionDialog({
  company,
  dialog,
  close,
  act,
}: {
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
  const titles = { terminate: "Terminate contract", renew: "Renew contract", convert: "Convert lead to deal" };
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
            <div><label className="label">Reason *</label><textarea className="input" required minLength={3} value={a} onChange={(e) => setA(e.target.value)} /></div>
            <div><label className="label">Effective date</label><input className="input" type="date" value={b} onChange={(e) => setB(e.target.value)} /></div>
          </>
        )}
        {dialog.kind === "renew" && (
          <>
            <div><label className="label">New end date *</label><input className="input" type="date" required value={a} onChange={(e) => setA(e.target.value)} /></div>
            <div><label className="label">Next renewal reminder</label><input className="input" type="date" value={b} onChange={(e) => setB(e.target.value)} /></div>
          </>
        )}
        {dialog.kind === "convert" && (
          <div><label className="label">Deal value (EGP)</label><input className="input" type="number" min={0} value={a} onChange={(e) => setA(e.target.value)} /></div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={close}>Cancel</button>
          <button className={dialog.kind === "terminate" ? "btn-danger" : "btn-primary"}>{titles[dialog.kind]}</button>
        </div>
      </form>
    </Modal>
  );
}
