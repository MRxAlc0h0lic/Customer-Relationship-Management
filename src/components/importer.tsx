"use client";
import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { ErrorNote } from "./ui";

interface Target { key: string; label: string; required: boolean; type: string }
interface Preview { sheetNames: string[]; sheet: string; headers: string[]; sample: Record<string, unknown>[]; totalRows: number; targets: Target[]; mapping: Record<string, string> }
interface Validation { totalRows: number; validRows: number; errors: { row: number; errors: string[] }[] }
interface CommitResult { committed: number; merged?: number; updated?: number; errors: { row: number; errors: string[] }[]; totalRows: number }

export function Importer({
  company,
  entities,
  basePath,
  hint,
}: {
  company: string;
  entities: { key: string; label: string }[];
  contactFieldCount?: number;
  /** API prefix for preview / validate / commit. Defaults to the company workspace importer. */
  basePath?: string;
  hint?: string;
}) {
  const base = basePath ?? `/api/c/${company}/import`;
  const [entity, setEntity] = useState(entities[0]?.key ?? "contacts");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState<Validation | null>(null);
  const [result, setResult] = useState<CommitResult | null>(null);
  const [mode, setMode] = useState<"valid_only" | "all_or_nothing">("valid_only");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function form(extra: Record<string, string> = {}) {
    const fd = new FormData();
    fd.set("file", file!);
    fd.set("entity", entity);
    if (preview?.sheet) fd.set("sheet", preview.sheet);
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    return fd;
  }

  async function run<T>(label: string, fn: () => Promise<T>) {
    setBusy(label);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function doPreview(sheet?: string) {
    if (!file) return;
    const fd = form();
    if (sheet) fd.set("sheet", sheet);
    const p = await run("preview", () => apiFetch<Preview>(`${base}/preview`, { method: "POST", body: fd }));
    if (p) {
      setPreview(p);
      setMapping(p.mapping);
      setValidation(null);
      setResult(null);
    }
  }

  async function doValidate() {
    const v = await run("validate", () => apiFetch<Validation>(`${base}/validate`, { method: "POST", body: form({ mapping: JSON.stringify(mapping) }) }));
    if (v) setValidation(v);
  }

  async function doCommit() {
    const r = await run("commit", () => apiFetch<CommitResult>(`${base}/commit`, { method: "POST", body: form({ mapping: JSON.stringify(mapping), mode }) }));
    if (r) setResult(r);
  }

  const mappedTargets = new Set(Object.values(mapping).filter(Boolean));
  const missingRequired = preview?.targets.filter((t) => t.required && !mappedTargets.has(t.key)) ?? [];

  return (
    <section className="panel space-y-5 p-5">
      <div className="kicker">import wizard</div>
      <p className="text-xs text-slate-400">
        {hint ?? "Workbooks with one sheet per company are fine: the sheet named for this workspace is opened automatically, and sheets named for another company are refused. Map a Workspace column to reject rows that belong to another company."}
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div>
          <label className="label" htmlFor="imp-entity">1 · Target entity</label>
          <select id="imp-entity" className="input" value={entity} onChange={(e) => { setEntity(e.target.value); setPreview(null); setValidation(null); setResult(null); }}>
            {entities.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="imp-file">2 · File (.xlsx / .csv, ≤ 10 MB, ≤ 5000 rows)</label>
          <input id="imp-file" className="input" type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setValidation(null); setResult(null); }} />
        </div>
        <div className="flex items-end">
          <button className="btn-primary" disabled={!file || !!busy} onClick={() => doPreview()}>{busy === "preview" ? "Reading…" : "Detect columns"}</button>
        </div>
      </div>
      <ErrorNote error={error} />

      {preview && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-400">
            <span>{preview.totalRows} data rows</span>
            {preview.sheetNames.length > 1 && (
              <select className="input !w-auto" value={preview.sheet} onChange={(e) => doPreview(e.target.value)} aria-label="Sheet">
                {preview.sheetNames.map((s) => <option key={s}>{s}</option>)}
              </select>
            )}
          </div>
          <div>
            <div className="label">3 · Map columns</div>
            <div className="overflow-x-auto rounded-lg border border-ink-600">
              <table className="table-base">
                <thead><tr><th>Sheet column</th><th>Sample</th><th>Maps to</th></tr></thead>
                <tbody>
                  {preview.headers.map((h) => (
                    <tr key={h}>
                      <td dir="auto" className="font-medium">{h}</td>
                      <td dir="auto" className="max-w-[260px] truncate text-xs text-slate-400">{preview.sample.slice(0, 3).map((r) => String(r[h] ?? "")).filter(Boolean).join(" · ")}</td>
                      <td>
                        <select className="input !py-1" value={mapping[h] ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [h]: e.target.value }))} aria-label={`Map ${h}`}>
                          <option value="">— ignore —</option>
                          {preview.targets.map((t) => (
                            <option key={t.key} value={t.key} disabled={mappedTargets.has(t.key) && mapping[h] !== t.key}>
                              {t.label}{t.required ? " *" : ""}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {missingRequired.length > 0 && <p className="mt-2 text-xs text-amber-300">Required fields not mapped: {missingRequired.map((m) => m.label).join(", ")}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-ghost" disabled={!!busy || missingRequired.length > 0} onClick={doValidate}>{busy === "validate" ? "Validating…" : "4 · Validate all rows"}</button>
            {validation && (
              <>
                <select className="input !w-auto" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} aria-label="Commit mode">
                  <option value="valid_only">Import valid rows, skip invalid</option>
                  <option value="all_or_nothing">All-or-nothing (abort if any error)</option>
                </select>
                <button className="btn-primary" disabled={!!busy || validation.validRows === 0} onClick={doCommit}>{busy === "commit" ? "Committing…" : `5 · Commit ${validation.validRows} rows`}</button>
              </>
            )}
          </div>
          {validation && (
            <div className="rounded-lg border border-ink-600 p-4 text-sm">
              <div className="flex gap-6 font-mono">
                <span>total {validation.totalRows}</span>
                <span className="text-emerald-300">valid {validation.validRows}</span>
                <span className="text-rose-300">invalid {validation.errors.length}</span>
              </div>
              {validation.errors.length > 0 && <ErrorReport errors={validation.errors} />}
            </div>
          )}
          {result && (
            <div className="rounded-lg border border-emerald-400/40 bg-emerald-400/10 p-4 text-sm text-emerald-200" role="status">
              {result.committed > 0
                ? `Imported ${result.committed} of ${result.totalRows} rows in a single transaction${result.merged ? ` (${result.merged} matched existing contacts and were linked)` : ""}${result.updated !== undefined ? ` — ${result.updated} changed` : ""}.`
                : "Nothing was imported."}
              {result.errors.length > 0 && ` ${result.errors.length} row(s) were skipped.`}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ErrorReport({ errors }: { errors: { row: number; errors: string[] }[] }) {
  function download() {
    const csv = "row,errors\n" + errors.map((e) => `${e.row},"${e.errors.join("; ").replace(/"/g, '""')}"`).join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "import-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="mt-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="label !mb-0">error report</span>
        <button className="btn-ghost !py-0.5 text-xs" onClick={download}>Download CSV</button>
      </div>
      <div className="max-h-64 overflow-y-auto rounded border border-ink-700">
        <table className="table-base">
          <thead><tr><th className="w-16">Row</th><th>Problems</th></tr></thead>
          <tbody>
            {errors.slice(0, 200).map((e) => (
              <tr key={e.row}><td className="font-mono">{e.row}</td><td className="text-rose-200">{e.errors.join(" · ")}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
