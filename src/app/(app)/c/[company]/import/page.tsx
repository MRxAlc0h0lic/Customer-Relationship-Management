import { getPrefs } from "@/server/prefs";
import { notFound } from "next/navigation";
import { pageCompanyCtx } from "@/server/http";
import { importHistory } from "@/server/services/import-export";
import { CONTACT_FIELDS, IMPORT_TARGETS, RESOURCES, resourceEnabledFor } from "@/lib/resources";
import { can } from "@/lib/rbac";
import type { CompanyKind } from "@/lib/companies";
import { dateTime } from "@/lib/format";
import { PageHeader, StatusBadge } from "@/components/ui";
import { Importer } from "@/components/importer";

export default async function ImportPage({ params }: { params: Promise<{ company: string }> }) {
  const { t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  const s = { role: ctx.role, canViewContracts: ctx.canViewContracts };
  const entities = IMPORT_TARGETS.map((key) => {
    if (key === "contacts") return { key, label: "Contacts", group: "crm" as const };
    const def = RESOURCES[key];
    return resourceEnabledFor(def, ctx.company.kind as CompanyKind) ? { key, label: def.label, group: def.group } : null;
  }).filter((e): e is NonNullable<typeof e> => !!e);
  const importable = entities.filter((e) => (e.group === "contracts" ? ctx.role === "FOUNDER_ADMIN" : can(s, e.group, "import")));
  const exportable = entities.filter((e) => (e.group === "contracts" ? ctx.role === "FOUNDER_ADMIN" : can(s, e.group, "export")));
  if (!importable.length && !exportable.length) notFound();
  const history = importable.length ? await importHistory(ctx) : [];
  return (
    <>
      <PageHeader kicker={ctx.company.name} title={t("ph.import.t")} subtitle="Upload .xlsx or .csv sheets (Arabic or English headers). Columns are auto-detected, every row is validated, and the commit runs in one database transaction." />
      {importable.length > 0 && <Importer company={ctx.company.slug} entities={importable.map(({ key, label }) => ({ key, label }))} contactFieldCount={CONTACT_FIELDS.length} />}

      {exportable.length > 0 && (
        <section className="panel mt-6 p-5">
          <div className="kicker mb-3">export</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {exportable.map((e) => (
              <div key={e.key} className="flex items-center justify-between rounded-md border border-ink-600 px-3 py-2 text-sm">
                <span>{e.label}</span>
                <span className="flex gap-1">
                  <a className="btn-ghost !py-0.5 text-xs" href={`/api/c/${ctx.company.slug}/export/${e.key}?format=csv`}>CSV</a>
                  <a className="btn-ghost !py-0.5 text-xs" href={`/api/c/${ctx.company.slug}/export/${e.key}?format=xlsx`}>XLSX</a>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {history.length > 0 && (
        <section className="panel mt-6 overflow-x-auto p-5">
          <div className="kicker mb-3">recent imports</div>
          <table className="table-base">
            <thead><tr><th>When</th><th>Entity</th><th>File</th><th>Rows</th><th>Imported</th><th>Errors</th><th>Status</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="font-mono text-xs">{dateTime(h.createdAt)}</td>
                  <td>{h.entity}</td>
                  <td dir="auto">{h.fileName}</td>
                  <td className="font-mono">{h.totalRows}</td>
                  <td className="font-mono text-emerald-300">{h.successRows}</td>
                  <td className="font-mono text-rose-300">{h.errorRows}</td>
                  <td><StatusBadge value={h.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
