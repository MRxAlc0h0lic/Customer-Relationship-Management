import { getPrefs } from "@/server/prefs";
import { pageActor } from "@/server/http";
import { listCompanyProfiles } from "@/server/services/company-profile";
import { PageHeader } from "@/components/ui";
import { CompanyProfilesEditor, type ProfileRow } from "@/components/company-profiles-editor";
import { Importer } from "@/components/importer";

export default async function CompanyProfilesPage() {
  const { t } = await getPrefs();
  const actor = await pageActor();
  const rows = (await listCompanyProfiles(actor)) as unknown as ProfileRow[];
  return (
    <>
      <PageHeader
        kicker={t("ph.kicker.tower")}
        title={t("ph.prof.t")}
        subtitle={t("ph.prof.s")}
        actions={
          <div className="flex gap-2">
            <a className="btn-ghost" href="/api/founder/companies/export?format=xlsx">Export .xlsx</a>
            <a className="btn-ghost" href="/api/founder/companies/export?format=csv">Export .csv</a>
          </div>
        }
      />
      <CompanyProfilesEditor rows={rows} />
      <div className="mt-6">
        <Importer
          company=""
          basePath="/api/founder/companies/import"
          entities={[{ key: "company-profiles", label: "Company profiles (one row per company)" }]}
          hint={'One row per company, identified by slug, name or Arabic name. Recognised columns include founded_year / سنة التأسيس, target_segment (B2B, B2C, B2B & B2C) and status (Active, Pre-launch / Upcoming). Blank cells keep the current value. A sheet named "Companies" is opened automatically.'}
        />
      </div>
    </>
  );
}
