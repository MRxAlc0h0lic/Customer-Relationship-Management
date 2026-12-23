import Link from "next/link";

export function Tabs({ tabs, active, param = "tab" }: { tabs: { key: string; label: string }[]; active: string; param?: string }) {
  return (
    <div className="flex gap-1 border-b border-ink-600">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={`?${param}=${t.key}`}
          className={`-mb-px border-b-2 px-3 py-2 text-sm ${t.key === active ? "border-accent text-white" : "border-transparent text-slate-400 hover:text-slate-200"}`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
