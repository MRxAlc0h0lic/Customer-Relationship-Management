"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { RESOURCES } from "@/lib/resources";
import { statusLabel, type MessageKey } from "@/lib/i18n";
import { RecordForm, invalidateOptions } from "./record-form";
import { Badge, Empty, ErrorNote, Modal } from "./ui";
import { usePrefs } from "./prefs";
import { CompanyLogoLoader } from "./company-logo-loader";

type Bucket = "overdue" | "today" | "upcoming" | "completed";
const BUCKETS: Bucket[] = ["overdue", "today", "upcoming", "completed"];
type Row = Record<string, unknown> & { id: string };
type Labels = Record<string, Record<string, string>>;

interface CompanyResponse {
  rows: Row[];
  labels: Labels;
  counts: Record<Bucket, number>;
  canViewContracts: boolean;
}
interface MineResponse {
  rows: (Row & { _company: string })[];
  labels: Record<string, Labels>;
  companies: Record<string, { slug: string; name: string; color: string }>;
  counts: Record<Bucket, number>;
}

export type LinkField = "leadId" | "dealId" | "contactId" | "contractId" | "eventId";

const PRIORITY_TONE: Record<string, "slate" | "sky" | "amber" | "rose"> = { LOW: "slate", MEDIUM: "sky", HIGH: "amber", URGENT: "rose" };
const TYPE_ICON: Record<string, string> = { TASK: "☐", CALL: "☎", MEETING: "◎", EMAIL: "✉", FOLLOW_UP: "↻", VISIT: "⌂", CHECK_IN: "✓", NOTE: "✎" };

/** Where each parent link opens inside the workspace. */
function parentHref(company: string, field: LinkField, id: string) {
  switch (field) {
    case "leadId":
      return `/c/${company}/leads?open=${id}`;
    case "dealId":
      return `/c/${company}/pipeline?view=table&open=${id}`;
    case "contactId":
      return `/c/${company}/contacts/${id}`;
    case "contractId":
      return `/c/${company}/contracts?open=${id}`;
    case "eventId":
      return `/c/${company}/m/events?open=${id}`;
  }
}
const LINK_KEYS: Record<LinkField, MessageKey> = { leadId: "task.link.lead", dealId: "task.link.deal", contactId: "task.link.contact", contractId: "task.link.contract", eventId: "task.link.event" };

/** datetime-local value in the viewer's zone. */
function toLocalInput(v: unknown) {
  if (!v) return "";
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function endOfTodayLocal() {
  const d = new Date();
  d.setHours(18, 0, 0, 0);
  if (d.getTime() < Date.now()) d.setHours(23, 59, 0, 0);
  return d.toISOString();
}

/**
 * CRM task workspace. `mode="company"` lists one company's tasks with assignee / priority filters;
 * `mode="mine"` lists the signed-in user's tasks across every workspace. `link` narrows it to the
 * tasks of one record (used in record drawers); `compact` is the dashboard widget.
 */
export function TasksBoard(props: {
  mode: "company" | "mine";
  company?: string;
  selfId: string;
  canCreate?: boolean;
  canUpdate?: boolean;
  canViewContracts?: boolean;
  link?: { field: LinkField; id: string };
  compact?: boolean;
  initialBucket?: Bucket;
}) {
  const { mode, company, selfId, canCreate = false, canUpdate = false, link, compact } = props;
  const { lang, t } = usePrefs();
  const [bucket, setBucket] = useState<Bucket>(props.initialBucket ?? (link ? "upcoming" : "today"));
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<CompanyResponse | MineResponse | null>(null);
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [quick, setQuick] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const tz = useMemo(() => new Date().getTimezoneOffset(), []);
  const params = useSearchParams();
  useEffect(() => {
    // Top-bar quick-create lands here with ?new=1.
    if (params.get("new") === "1" && mode === "company" && canCreate && !compact && !link) setCreating(true);
  }, [params, mode, canCreate, compact, link]);

  const url = useMemo(() => {
    const sp = new URLSearchParams({ bucket, tz: String(tz) });
    if (mode === "mine") return `/api/me/tasks?${sp}`;
    if (assignee) sp.set("assignee", assignee);
    if (priority) sp.set("priority", priority);
    if (q) sp.set("q", q);
    if (link) sp.set("link", `${link.field}:${link.id}`);
    if (compact) sp.set("limit", "6");
    return `/api/c/${company}/tasks?${sp}`;
  }, [mode, company, bucket, tz, assignee, priority, q, link, compact]);

  // First load only: if no bucket was requested and the default one is empty, open the first
  // bucket that has work in it (overdue → today → upcoming).
  const autoPick = useRef(!props.initialBucket);
  const load = useCallback(async () => {
    try {
      const res = await apiFetch<CompanyResponse | MineResponse>(url);
      if (autoPick.current) {
        autoPick.current = false;
        const first = (["overdue", "today", "upcoming"] as Bucket[]).find((b) => res.counts[b] > 0);
        if (res.rows.length === 0 && first && first !== bucket) {
          setBucket(first);
          return;
        }
      }
      setData(res);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("f.failed"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, t]);

  useEffect(() => {
    const h = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(h);
  }, [load, q]);

  useEffect(() => {
    if (mode !== "company" || compact || link) return;
    apiFetch<{ id: string; name: string }[]>(`/api/c/${company}/members`).then(setMembers).catch(() => setMembers([]));
  }, [mode, company, compact, link]);

  const slugOf = (r: Row) => (mode === "mine" ? (r as Row & { _company: string })._company : company!);
  const labelsOf = (r: Row): Labels => (mode === "mine" ? ((data as MineResponse).labels[slugOf(r)] ?? {}) : (data as CompanyResponse).labels);

  async function patch(r: Row, json: Record<string, unknown>) {
    setError(null);
    try {
      await apiFetch(`/api/c/${slugOf(r)}/r/activities/${r.id}`, { method: "PATCH", json });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("f.failed"));
    }
  }

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!quick.trim() || !company) return;
    try {
      await apiFetch(`/api/c/${company}/r/activities`, {
        method: "POST",
        json: { subject: quick.trim(), type: "TASK", status: "OPEN", priority: "MEDIUM", dueAt: endOfTodayLocal(), assigneeId: selfId, ...(link ? { [link.field]: link.id } : {}) },
      });
      setQuick("");
      if (bucket !== "today") setBucket("today");
      else await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("f.failed"));
    }
  }

  const fields = RESOURCES.activities.fields.filter((f) => f.name !== "contractId" || (props.canViewContracts ?? false));
  const counts = data?.counts;
  const rows = data?.rows ?? [];
  const bucketKey: Record<Bucket, MessageKey> = { overdue: "task.overdue", today: "task.today", upcoming: "task.upcoming", completed: "task.completed" };

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <div className="flex flex-wrap items-center gap-2">
        <div className={`seg ${compact ? "w-full flex-wrap justify-between" : ""}`} role="tablist" aria-label={t("task.buckets")}>
          {BUCKETS.map((b) => (
            <button key={b} role="tab" aria-selected={bucket === b} className={`seg-opt ${compact ? "!px-2 text-xs" : ""}`} onClick={() => setBucket(b)}>
              {t(bucketKey[b])}
              <span className={`seg-count ${b === "overdue" && counts?.overdue ? "!bg-rose-500/15 !text-rose-300" : ""}`}>{counts ? counts[b] : "·"}</span>
            </button>
          ))}
        </div>
        {mode === "company" && !compact && !link && (
          <>
            <select className="input !h-9 !w-auto !py-0 text-sm" value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label={t("task.assignee")}>
              <option value="">{t("task.everyone")}</option>
              <option value="me">{t("task.assignedToMe")}</option>
              <option value="unassigned">{t("task.unassigned")}</option>
              {members.filter((m) => m.id !== selfId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <select className="input !h-9 !w-auto !py-0 text-sm" value={priority} onChange={(e) => setPriority(e.target.value)} aria-label={t("task.priority")}>
              <option value="">{t("task.anyPriority")}</option>
              {["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => <option key={p} value={p}>{statusLabel(lang, p)}</option>)}
            </select>
            <input className="input !h-9 max-w-[220px]" placeholder={t("t.search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("t.searchAria")} />
          </>
        )}
        {mode === "company" && canCreate && !compact && (
          <button className="btn-primary ms-auto" onClick={() => setCreating(true)}>+ {t("task.new")}</button>
        )}
      </div>

      {mode === "company" && canCreate && (
        <form onSubmit={quickAdd} className="flex items-center gap-2">
          <input className="input" placeholder={compact ? t("task.quickAddShort") : t("task.quickAdd")} value={quick} onChange={(e) => setQuick(e.target.value)} aria-label={t("task.quickAdd")} dir="auto" />
          <button className="btn-ghost shrink-0" disabled={!quick.trim()}>{t("task.add")}</button>
        </form>
      )}

      <ErrorNote error={error} />

      {!data ? (
        <div className="panel"><CompanyLogoLoader label={t("t.loading")} /></div>
      ) : rows.length === 0 ? (
        <Empty>{t(bucket === "overdue" ? "task.emptyOverdue" : bucket === "completed" ? "task.emptyDone" : "task.empty")}</Empty>
      ) : (
        <ul className="panel divide-y divide-ink-700/70 overflow-hidden">
          {rows.map((r) => {
            const slug = slugOf(r);
            const labels = labelsOf(r);
            const done = r.status === "DONE";
            const cancelled = r.status === "CANCELLED";
            const overdue = !done && !cancelled && !!r.dueAt && new Date(String(r.dueAt)) < new Date();
            const editable = mode === "mine" || canUpdate;
            const company = mode === "mine" ? (data as MineResponse).companies[slug] : null;
            const links = (["leadId", "dealId", "contactId", "contractId", "eventId"] as LinkField[]).filter((f) => r[f] && (!link || link.field !== f));
            return (
              <li key={r.id} className={`group flex items-start gap-3 ${compact ? "flex-wrap px-3 py-2.5" : "px-4 py-3"} ${done || cancelled ? "opacity-60" : ""}`}>
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-sky-500"
                  checked={done}
                  disabled={!editable || cancelled}
                  onChange={() => patch(r, { status: done ? "OPEN" : "DONE" })}
                  aria-label={done ? t("t.reopen") : t("t.markDone")}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-500" aria-hidden>{TYPE_ICON[String(r.type)] ?? "☐"}</span>
                    {mode === "company" ? (
                      <button className={`text-start text-sm font-medium text-white hover:text-accent ${done ? "line-through" : ""}`} dir="auto" onClick={() => setEditing(r)}>
                        {String(r.subject)}
                      </button>
                    ) : (
                      <Link href={`/c/${slug}/tasks`} className={`text-sm font-medium text-white hover:text-accent ${done ? "line-through" : ""}`} dir="auto">{String(r.subject)}</Link>
                    )}
                    {r.priority ? <Badge tone={PRIORITY_TONE[String(r.priority)] ?? "slate"}>{statusLabel(lang, String(r.priority))}</Badge> : null}
                    {cancelled && <Badge tone="rose">{statusLabel(lang, "CANCELLED")}</Badge>}
                    {company && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: company.color }} />
                        {company.name}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    {links.map((f) => (
                      <Link key={f} href={parentHref(slug, f, String(r[f]))} className="inline-flex items-center gap-1 hover:text-accent">
                        <span className="text-slate-500">{t(LINK_KEYS[f])}:</span>
                        <span dir="auto" className="max-w-[220px] truncate">{labels[f]?.[String(r[f])] ?? "…"}</span>
                      </Link>
                    ))}
                    {r.assigneeId ? (
                      <span>{t("task.assignee")}: {r.assigneeId === selfId ? t("task.me") : (labels.assigneeId?.[String(r.assigneeId)] ?? "…")}</span>
                    ) : (
                      <span className="text-slate-500">{t("task.unassigned")}</span>
                    )}
                  </div>
                </div>
                <div className={`flex shrink-0 flex-col gap-1 ${compact ? "w-full items-start ps-7" : "items-end"}`}>
                  {editable && !done && !cancelled && !compact ? (
                    <input
                      type="datetime-local"
                      className={`input !h-8 !w-[190px] !py-0 text-xs ${overdue ? "!border-rose-500/50 !text-rose-300" : ""}`}
                      defaultValue={toLocalInput(r.dueAt)}
                      key={String(r.dueAt)}
                      onBlur={(e) => {
                        const v = e.target.value;
                        if (v === toLocalInput(r.dueAt)) return;
                        void patch(r, { dueAt: v ? new Date(v).toISOString() : null });
                      }}
                      aria-label={t("task.due")}
                    />
                  ) : (
                    <span className={`font-mono text-xs ${overdue ? "text-rose-300" : "text-slate-400"}`}>
                      {done && r.completedAt ? `✓ ${new Date(String(r.completedAt)).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}` : r.dueAt ? new Date(String(r.dueAt)).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—"}
                    </span>
                  )}
                  {overdue && <span className="text-[11px] text-rose-300">{t("task.overdue")}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {compact && company && (
        <Link href={`/c/${company}/tasks`} className="block text-xs text-accent hover:underline">{t("task.openWorkspace")} {lang === "ar" ? "←" : "→"}</Link>
      )}

      {mode === "company" && (
        <>
          <Modal open={creating} onClose={() => setCreating(false)} title={t("t.newTitle", { what: t("task.one") })} wide>
            <RecordForm
              company={company!}
              fields={fields}
              initial={undefined}
              submitLabel={t("f.create")}
              onSubmit={async (d) => {
                await apiFetch(`/api/c/${company}/r/activities`, { method: "POST", json: { ...d, ...(link ? { [link.field]: link.id } : {}) } });
                setCreating(false);
                invalidateOptions();
                await load();
              }}
            />
          </Modal>
          <Modal open={!!editing} onClose={() => setEditing(null)} title={t(canUpdate ? "t.editTitle" : "t.viewTitle", { what: t("task.one") })} wide>
            {editing && (
              <RecordForm
                key={editing.id}
                company={company!}
                fields={fields}
                initial={editing}
                readOnly={!canUpdate}
                onSubmit={async (d) => {
                  await apiFetch(`/api/c/${company}/r/activities/${editing.id}`, { method: "PATCH", json: d });
                  setEditing(null);
                  await load();
                }}
              />
            )}
          </Modal>
        </>
      )}
    </div>
  );
}
