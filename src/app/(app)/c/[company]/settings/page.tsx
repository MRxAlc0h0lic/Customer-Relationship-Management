import { getPrefs } from "@/server/prefs";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { pageCompanyCtx } from "@/server/http";
import { listMembers } from "@/server/services/crm";
import { serialize } from "@/server/audit";
import { can, ROLE_LABELS } from "@/lib/rbac";
import { ago } from "@/lib/format";
import { Badge, PageHeader } from "@/components/ui";
import { PipelineEditor } from "@/components/pipeline-editor";
import { CustomFieldsEditor } from "@/components/custom-fields-editor";

export default async function SettingsPage({ params }: { params: Promise<{ company: string }> }) {
  const { t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  if (!can({ role: ctx.role }, "settings", "read")) notFound();
  const canEdit = can({ role: ctx.role }, "settings", "update") && (!ctx.paused || ctx.role === "FOUNDER_ADMIN");
  const [pipelines, fields, members] = await Promise.all([
    db.pipeline.findMany({ where: { companyId: ctx.company.id, deletedAt: null }, include: { stages: { orderBy: { order: "asc" } } }, orderBy: { createdAt: "asc" } }),
    db.customFieldDef.findMany({ where: { companyId: ctx.company.id }, orderBy: [{ entity: "asc" }, { order: "asc" }] }),
    listMembers(ctx),
  ]);
  return (
    <>
      <PageHeader kicker={ctx.company.name} title={t("ph.settings.t")} subtitle={t("ph.settings.s")} />
      <div className="space-y-6">
        <PipelineEditor company={ctx.company.slug} pipelines={serialize(pipelines)} canEdit={canEdit} />
        <CustomFieldsEditor company={ctx.company.slug} fields={serialize(fields)} canEdit={canEdit} />
        <section className="panel overflow-x-auto p-5">
          <div className="kicker mb-3">team members</div>
          <table className="table-base">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last seen</th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td className="text-slate-400">{m.email ?? "—"}</td>
                  <td><Badge tone="sky">{ROLE_LABELS[m.role]}</Badge></td>
                  <td className="space-x-1">{m.isSuspended ? <Badge tone="rose">suspended</Badge> : <Badge tone="green">active</Badge>}{m.pausedOperations && <Badge tone="amber">paused</Badge>}</td>
                  <td className="font-mono text-xs">{ago(m.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-slate-500">Roles, suspensions and pauses are managed by the Founder in the Control Tower.</p>
        </section>
      </div>
    </>
  );
}
