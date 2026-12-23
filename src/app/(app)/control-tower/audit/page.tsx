import { db } from "@/server/db";
import { PageHeader } from "@/components/ui";
import { AuditViewer } from "@/components/audit-viewer";

export default async function TowerAuditPage() {
  const companies = await db.company.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  return (
    <>
      <PageHeader kicker="founder control tower" title="Audit trail" subtitle="Every mutation across the group with JSON before/after diffs. Click a row to expand." />
      <AuditViewer endpoint="/api/founder/audit" companies={companies} />
    </>
  );
}
