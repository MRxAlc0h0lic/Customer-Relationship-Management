import { getPrefs } from "@/server/prefs";
import { db } from "@/server/db";
import { pageActor } from "@/server/http";
import { listUsers } from "@/server/services/founder";
import { PageHeader } from "@/components/ui";
import { UsersAdmin } from "@/components/users-admin";

export default async function UsersPage() {
  const { t } = await getPrefs();
  const actor = await pageActor();
  const [users, companies] = await Promise.all([listUsers(actor), db.company.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true } })]);
  return (
    <>
      <PageHeader
        kicker={t("ph.kicker.tower")}
        title={t("ph.users.t")}
        subtitle={t("ph.users.s")}
      />
      <UsersAdmin users={users as never} companies={companies} selfId={actor.id} />
    </>
  );
}
