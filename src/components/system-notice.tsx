import type { ReactNode } from "react";

/**
 * Full-page notice for conditions that are not the visitor's fault (database not configured or not
 * reachable, unexpected server error). Plain markup with no hooks, so server pages and client error
 * boundaries can both render it.
 */
export function SystemNotice({ tone = "amber", title, children, actions }: { tone?: "amber" | "rose"; title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="flex min-h-[70vh] items-center justify-center p-4">
      <div className="panel w-full max-w-lg p-6">
        <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-full ${tone === "rose" ? "bg-rose-500/15 text-rose-300" : "bg-amber-500/15 text-amber-300"}`} aria-hidden>
          !
        </div>
        <h1 className="text-lg font-semibold text-white">{title}</h1>
        <div className="mt-2 space-y-2 text-sm text-slate-300">{children}</div>
        {actions && <div className="mt-5 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </main>
  );
}
