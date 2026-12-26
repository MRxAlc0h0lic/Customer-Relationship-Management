"use client";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { statusLabel } from "@/lib/i18n";
import { usePrefs } from "./prefs";

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "sky" | "green" | "amber" | "rose" | "violet" }) {
  const tones: Record<string, string> = {
    slate: "border-slate-500/30 bg-slate-500/10 text-slate-300",
    sky: "border-sky-400/30 bg-sky-400/10 text-sky-300",
    green: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
    amber: "border-amber-400/30 bg-amber-400/10 text-amber-300",
    rose: "border-rose-400/30 bg-rose-400/10 text-rose-300",
    violet: "border-violet-400/30 bg-violet-400/10 text-violet-300",
  };
  return <span className={`badge inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide ${tones[tone]}`}>{children}</span>;
}

const STATUS_TONES: Record<string, "slate" | "sky" | "green" | "amber" | "rose" | "violet"> = {
  ACTIVE: "green", WON: "green", PAID: "green", APPROVED: "green", DONE: "green", COMPLETED: "green", DELIVERED: "green", CONFIRMED: "green", ACCEPTED: "green", POSITIVE: "green", CONVERTED: "green", QUALIFIED: "sky", RENEWED: "green",
  OPEN: "sky", NEW: "sky", SENT: "sky", IN_PROGRESS: "sky", LIVE: "sky", PLANNING: "sky", PLANNED: "sky", CONTACTED: "sky", FOLLOWED_UP: "sky",
  PENDING: "amber", DRAFT: "slate", IN_REVIEW: "amber", REVISION: "amber", ON_HOLD: "amber", PAUSED: "amber", SUSPENDED: "amber", PROSPECT: "slate", OVERDUE: "rose", NEUTRAL: "slate",
  LOST: "rose", REJECTED: "rose", CANCELLED: "rose", TERMINATED: "rose", EXPIRED: "rose", VOID: "rose", DECLINED: "rose", NEGATIVE: "rose", UNQUALIFIED: "rose",
};

const TONE_HEX: Record<string, string> = { slate: "#94a3b8", sky: "#38bdf8", green: "#10b981", amber: "#f59e0b", rose: "#f43f5e", violet: "#8b5cf6" };

/** Plan B status chip: tinted pill with a coloured dot. */
export function StatusBadge({ value }: { value: unknown }) {
  const { lang } = usePrefs();
  if (value === null || value === undefined || value === "") return <span className="text-slate-600">—</span>;
  const v = String(value);
  return <span className="status-chip" style={{ ["--c" as string]: TONE_HEX[STATUS_TONES[v] ?? "violet"] }}>{statusLabel(lang, v)}</span>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const { t } = usePrefs();
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  // Portal to <body>: glass ancestors must never become the containing block of this fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 pt-16" onMouseDown={onClose}>
      <div className={`glass-solid w-full rounded-tile ${wide ? "max-w-4xl" : "max-w-xl"} shadow-2xl`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between border-b border-ink-600 px-5 py-3.5">
          <h2 className="text-base font-bold text-white">{title}</h2>
          <button className="text-slate-400 hover:text-white" onClick={onClose} aria-label={t("ui.close")}>✕</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Stat({ label, value, hint, accent }: { label: string; value: ReactNode; hint?: ReactNode; accent?: string }) {
  return (
    <div className="panel p-4">
      <div className="kicker" style={accent ? { color: accent } : undefined}>{label}</div>
      <div className="mt-2 font-mono text-2xl font-semibold text-white">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

export function PageHeader({ kicker, title, subtitle, actions }: { kicker?: string; title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {kicker && <div className="kicker mb-1">{kicker}</div>}
        <h1 className="text-[clamp(22px,3vw,30px)] font-bold leading-tight text-white">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-slate-400">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200" role="alert">{error}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-ink-600 p-8 text-center text-sm text-slate-500">{children}</div>;
}
