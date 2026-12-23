import { getPrefs } from "@/server/prefs";
import { db } from "@/server/db";
import { PageHeader } from "@/components/ui";
import { AuditViewer } from "@/components/audit-viewer";

export default async function TowerAuditPage() {
  const { t } = await getPrefs();
  const companies = await db.company.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  return (
    <>
      <PageHeader kicker={t("ph.kicker.tower")} title={t("ph.taud.t")} subtitle={t("ph.taud.s")} />
      <AuditViewer endpoint="/api/founder/audit" companies={companies} />
    </>
  );
}
