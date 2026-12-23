"use client";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { getResource, type FieldDef } from "@/lib/resources";
import { ErrorNote } from "./ui";
import { usePrefs } from "./prefs";
import { fieldLabel, statusLabel } from "@/lib/i18n";

export interface CustomFieldLite {
  key: string;
  label: string;
  type: "TEXT" | "NUMBER" | "DATE" | "SELECT" | "BOOLEAN";
  options: string[];
  required: boolean;
}

type Opt = { id: string; label: string };
const optionCache = new Map<string, Promise<Opt[]>>();

/** Load selectable options for ref / user fields (same company only — the API enforces scope). */
export function loadOptions(company: string, field: FieldDef, extra?: string): Promise<Opt[]> {
  const key = `${company}|${field.type}|${field.ref}|${extra ?? ""}`;
  if (!optionCache.has(key)) {
    let p: Promise<Opt[]>;
    if (field.type === "user") {
      p = apiFetch<{ id: string; name: string; role: string }[]>(`/api/c/${company}/members`).then((r) => r.map((u) => ({ id: u.id, label: `${u.name} · ${u.role.replace("_", " ").toLowerCase()}` })));
    } else if (field.ref === "contacts") {
      p = apiFetch<{ rows: { id: string; firstName: string; lastName?: string; organization?: string }[] }>(`/api/c/${company}/contacts?pageSize=500`).then((r) =>
        r.rows.map((c) => ({ id: c.id, label: [c.firstName, c.lastName].filter(Boolean).join(" ") + (c.organization ? ` — ${c.organization}` : "") })),
      );
    } else if (field.ref === "pipelines") {
      p = apiFetch<{ pipelines: { id: string; name: string }[] }>(`/api/c/${company}/board`).then((r) => r.pipelines.map((x) => ({ id: x.id, label: x.name })));
    } else if (field.ref === "stages") {
      p = apiFetch<{ pipeline: { stages: { id: string; name: string }[] } | null }>(`/api/c/${company}/board${extra ? `?pipelineId=${extra}` : ""}`).then((r) => (r.pipeline?.stages ?? []).map((s) => ({ id: s.id, label: s.name })));
    } else {
      const def = getResource(field.ref!);
      p = apiFetch<{ rows: Record<string, unknown>[] }>(`/api/c/${company}/r/${field.ref}?pageSize=500`).then((r) =>
        r.rows.map((x) => ({ id: x.id as string, label: String(x[def?.titleField ?? "id"] ?? x.id) })),
      );
    }
    optionCache.set(key, p.catch((e) => {
      optionCache.delete(key);
      throw e;
    }));
  }
  return optionCache.get(key)!;
}

export function invalidateOptions() {
  optionCache.clear();
}

function toInputValue(f: FieldDef, v: unknown): string | boolean {
  if (v === null || v === undefined) return f.type === "boolean" ? false : "";
  if (f.type === "boolean") return !!v;
  if (f.type === "date") return String(v).slice(0, 10);
  if (f.type === "datetime") {
    const d = new Date(v as string);
    if (Number.isNaN(d.getTime())) return "";
    const off = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - off).toISOString().slice(0, 16);
  }
  if (f.type === "tags" && Array.isArray(v)) return v.join(", ");
  return String(v);
}

function fromInputValue(f: FieldDef, v: string | boolean): unknown {
  if (f.type === "boolean") return v;
  if (v === "") return null;
  if (f.type === "datetime") return new Date(v as string).toISOString();
  return v;
}

export function RecordForm({
  company,
  fields,
  customFields = [],
  initial,
  onSubmit,
  submitLabel,
  readOnly = false,
}: {
  company: string;
  fields: FieldDef[];
  customFields?: CustomFieldLite[];
  initial?: Record<string, unknown>;
  onSubmit: (data: Record<string, unknown>) => Promise<void>;
  submitLabel?: string;
  readOnly?: boolean;
}) {
  const { lang, t } = usePrefs();
  const editable = useMemo(() => fields.filter((f) => !f.hidden && (!f.readOnly || initial)), [fields, initial]);
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(editable.map((f) => [f.name, toInputValue(f, initial ? initial[f.name] : f.default)])),
  );
  const [cf, setCf] = useState<Record<string, string | boolean>>(() => {
    const src = (initial?.customFields as Record<string, unknown>) ?? {};
    return Object.fromEntries(customFields.map((c) => [c.key, c.type === "BOOLEAN" ? !!src[c.key] : String(src[c.key] ?? "")]));
  });
  const [options, setOptions] = useState<Record<string, Opt[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pipelineId = values.pipelineId as string | undefined;
  useEffect(() => {
    for (const f of editable) {
      if (f.type !== "ref" && f.type !== "user") continue;
      loadOptions(company, f, f.ref === "stages" ? pipelineId || undefined : undefined)
        .then((o) => setOptions((prev) => ({ ...prev, [f.name]: o })))
        .catch(() => setOptions((prev) => ({ ...prev, [f.name]: [] })));
    }
  }, [company, editable, pipelineId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data: Record<string, unknown> = {};
      for (const f of editable) {
        if (f.readOnly) continue;
        const v = fromInputValue(f, values[f.name]);
        // On edit, only send changed fields.
        if (initial && JSON.stringify(toInputValue(f, initial[f.name])) === JSON.stringify(values[f.name])) continue;
        data[f.name] = v;
      }
      if (customFields.length) data.customFields = Object.fromEntries(Object.entries(cf).map(([k, v]) => [k, v === "" ? null : v]));
      await onSubmit(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("f.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {editable.map((f) => (
          <div key={f.name} className={f.type === "textarea" ? "sm:col-span-2" : ""}>
            <label className="label" htmlFor={`f-${f.name}`}>
              {fieldLabel(lang, f.label)} {f.required && <span className="text-accent">*</span>}
            </label>
            <FieldInput
              f={f}
              value={values[f.name]}
              options={options[f.name]}
              disabled={readOnly || !!f.readOnly}
              onChange={(v) => setValues((p) => ({ ...p, [f.name]: v, ...(f.name === "pipelineId" ? { stageId: "" } : {}) }))}
            />
          </div>
        ))}
        {customFields.map((c) => (
          <div key={`cf-${c.key}`}>
            <label className="label" htmlFor={`cf-${c.key}`}>
              {c.label} <span className="text-violet-300/70">{t("f.custom")}</span> {c.required && <span className="text-accent">*</span>}
            </label>
            {c.type === "BOOLEAN" ? (
              <input id={`cf-${c.key}`} type="checkbox" disabled={readOnly} checked={!!cf[c.key]} onChange={(e) => setCf((p) => ({ ...p, [c.key]: e.target.checked }))} />
            ) : c.type === "SELECT" ? (
              <select id={`cf-${c.key}`} className="input" disabled={readOnly} value={String(cf[c.key] ?? "")} onChange={(e) => setCf((p) => ({ ...p, [c.key]: e.target.value }))}>
                <option value="">—</option>
                {c.options.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input id={`cf-${c.key}`} className="input" disabled={readOnly} type={c.type === "NUMBER" ? "number" : c.type === "DATE" ? "date" : "text"} value={String(cf[c.key] ?? "")} onChange={(e) => setCf((p) => ({ ...p, [c.key]: e.target.value }))} />
            )}
          </div>
        ))}
      </div>
      <ErrorNote error={error} />
      {!readOnly && (
        <div className="flex justify-end">
          <button className="btn-primary" disabled={busy}>{busy ? t("f.saving") : (submitLabel ?? t("f.save"))}</button>
        </div>
      )}
    </form>
  );
}

function FieldInput({ f, value, options, disabled, onChange }: { f: FieldDef; value: string | boolean; options?: Opt[]; disabled: boolean; onChange: (v: string | boolean) => void }) {
  const { lang, t } = usePrefs();
  const id = `f-${f.name}`;
  switch (f.type) {
    case "textarea":
      return <textarea id={id} className="input min-h-[90px]" dir="auto" disabled={disabled} value={String(value)} onChange={(e) => onChange(e.target.value)} required={f.required} />;
    case "boolean":
      return <input id={id} type="checkbox" className="h-4 w-4 accent-sky-400" disabled={disabled} checked={!!value} onChange={(e) => onChange(e.target.checked)} />;
    case "select":
      return (
        <select id={id} className="input" disabled={disabled} value={String(value)} onChange={(e) => onChange(e.target.value)} required={f.required}>
          {!f.required && <option value="">—</option>}
          {f.options?.map((o) => <option key={o} value={o}>{statusLabel(lang, o)}</option>)}
        </select>
      );
    case "ref":
    case "user":
      return (
        <select id={id} className="input" disabled={disabled || !options} value={String(value)} onChange={(e) => onChange(e.target.value)} required={f.required}>
          <option value="">{options ? "—" : t("t.loading")}</option>
          {options?.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      );
    default: {
      const types: Record<string, string> = { int: "number", money: "number", percent: "number", date: "date", datetime: "datetime-local", email: "email", url: "url" };
      const type = types[f.type] ?? "text";
      return (
        <input
          id={id}
          className="input"
          dir="auto"
          type={type}
          step={f.type === "money" ? "0.01" : f.type === "percent" ? "0.1" : undefined}
          disabled={disabled}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          required={f.required}
        />
      );
    }
  }
}
