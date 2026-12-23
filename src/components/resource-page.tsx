import { db } from "@/server/db";
import type { CompanyCtx } from "@/server/context";
import { tablePerms } from "@/server/perms";
import { requireResource } from "@/server/services/resource";
import { ResourceTable } from "./resource-table";
import type { CustomFieldLite } from "./record-form";

/** Server wrapper: resolves module definition, custom fields and permissions for a resource table. */
export async function ResourceSection({ ctx, resourceKey, initialFilters }: { ctx: CompanyCtx; resourceKey: string; initialFilters?: Record<string, string> }) {
  const def = requireResource(ctx, resourceKey);
  const cfs = def.customFields
    ? await db.customFieldDef.findMany({ where: { companyId: ctx.company.id, entity: def.key }, orderBy: { order: "asc" } })
    : [];
  return (
    <ResourceTable
      company={ctx.company.slug}
      resourceKey={def.key}
      endpoint={`/api/c/${ctx.company.slug}/r/${def.key}`}
      fields={def.fields}
      customFields={cfs.map((c) => ({ key: c.key, label: c.label, type: c.type, options: c.options, required: c.required })) as CustomFieldLite[]}
      singular={def.singular}
      perms={tablePerms(ctx, def.group)}
      freezable={def.freezable}
      initialFilters={initialFilters}
      scaleTier={ctx.company.scaleTier}
      selfId={ctx.actor.id}
      canViewContracts={ctx.canViewContracts}
      taskPerms={(({ create, update }) => ({ create, update }))(tablePerms(ctx, "activity"))}
    />
  );
}
