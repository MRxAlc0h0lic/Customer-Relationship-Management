"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { Badge, ErrorNote } from "./ui";

interface Field { id: string; entity: string; key: string; label: string; type: string; options: string[]; required: boolean }

export function CustomFieldsEditor({ company, fields, canEdit }: { company: string; fields: Field[]; canEdit: boolean }) {
  const router = useRouter();
  const [f, setF] = useState({ entity: "leads", key: "", label: "", type: "TEXT", options: "", required: false });
  const [error, setError] = useState<string | null>(null);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch(`/api/c/${company}/custom-fields`, { method: "POST", json: { ...f, options: f.options.split(",").map((s) => s.trim()).filter(Boolean) } });
      setF({ ...f, key: "", label: "", options: "" });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    }
  }
  async function remove(id: string) {
    if (!window.confirm("Delete this custom field definition? Stored values are kept but hidden.")) return;
    try {
      await apiFetch(`/api/c/${company}/custom-fields/${id}`, { method: "DELETE" });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    }
  }
  return (
    <section className="panel p-5">
      <div className="kicker mb-3">custom fields (contacts · leads · deals)</div>
      <table className="table-base mb-4">
        <thead><tr><th>Entity</th><th>Key</th><th>Label</th><th>Type</th><th>Options</th><th /></tr></thead>
        <tbody>
          {fields.length === 0 && <tr><td colSpan={6} className="text-slate-500">No custom fields.</td></tr>}
          {fields.map((x) => (
            <tr key={x.id}>
              <td>{x.entity}</td>
              <td className="font-mono text-xs">{x.key}</td>
              <td>{x.label} {x.required && <Badge tone="amber">required</Badge>}</td>
              <td>{x.type}</td>
              <td className="text-xs text-slate-400">{x.options.join(", ")}</td>
              <td className="text-right">{canEdit && <button className="btn-danger !py-0.5 text-xs" onClick={() => remove(x.id)}>Delete</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {canEdit && (
        <form onSubmit={add} className="grid grid-cols-2 gap-2 md:grid-cols-7">
          <select className="input" value={f.entity} onChange={(e) => setF({ ...f, entity: e.target.value })} aria-label="Entity">
            <option value="contacts">contacts</option><option value="leads">leads</option><option value="deals">deals</option>
          </select>
          <input className="input" placeholder="key (snake_case)" required value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} />
          <input className="input" placeholder="Label" required value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
          <select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} aria-label="Type">
            {["TEXT", "NUMBER", "DATE", "SELECT", "BOOLEAN"].map((t) => <option key={t}>{t}</option>)}
          </select>
          <input className="input" placeholder="options, comma separated" disabled={f.type !== "SELECT"} value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.required} onChange={(e) => setF({ ...f, required: e.target.checked })} /> required</label>
          <button className="btn-primary">Add field</button>
        </form>
      )}
      <div className="mt-3"><ErrorNote error={error} /></div>
    </section>
  );
}
