import { db } from "@/server/db";
import { pageActor } from "@/server/http";
import { listUsers } from "@/server/services/founder";
import { PageHeader } from "@/components/ui";
import { UsersAdmin } from "@/components/users-admin";

export default async function UsersPage() {
  const actor = await pageActor();
  const [users, companies] = await Promise.all([listUsers(actor), db.company.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true } })]);
  return (
    <>
      <PageHeader
        kicker="founder control tower"
        title="Users, roles & permissions"
        subtitle="Create users, assign per-company roles, grant contract visibility, suspend accounts, pause individual operators and reset passwords."
      />
      <UsersAdmin users={users as never} companies={companies} selfId={actor.id} />
    </>
  );
}
