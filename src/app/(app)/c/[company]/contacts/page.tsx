import { getPrefs } from "@/server/prefs";
import { db } from "@/server/db";
import { pageCompanyCtx } from "@/server/http";
import { tablePerms } from "@/server/perms";
import { CONTACT_FIELDS } from "@/lib/resources";
import { PageHeader } from "@/components/ui";
import { ResourceTable } from "@/components/resource-table";
import type { CustomFieldLite } from "@/components/record-form";

export default async function ContactsPage({ params }: { params: Promise<{ company: string }> }) {
  const { t } = await getPrefs();
  const ctx = await pageCompanyCtx((await params).company);
  const cfs = await db.customFieldDef.findMany({ where: { companyId: ctx.company.id, entity: "contacts" }, orderBy: { order: "asc" } });
  return (
    <>
      <PageHeader
        kicker={ctx.company.name}
        title={t("ph.contacts.t")}
        subtitle={t("ph.contacts.s")}
      />
      <ResourceTable
        company={ctx.company.slug}
        resourceKey="contacts"
        endpoint={`/api/c/${ctx.company.slug}/contacts`}
        fields={CONTACT_FIELDS}
        customFields={cfs.map((c) => ({ key: c.key, label: c.label, type: c.type, options: c.options, required: c.required })) as CustomFieldLite[]}
        singular="Contact"
        perms={tablePerms(ctx, "crm")}
        scaleTier={ctx.company.scaleTier}
        selfId={ctx.actor.id}
        canViewContracts={ctx.canViewContracts}
        taskPerms={(({ create, update }) => ({ create, update }))(tablePerms(ctx, "activity"))}
      />
    </>
  );
}
