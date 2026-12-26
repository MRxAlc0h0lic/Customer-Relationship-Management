import "server-only";
import { companiesForActor, pageActor } from "./http";
import { topBarCompanies } from "./topbar";

/** What every AppShell needs: the signed-in user and the workspaces they can open. */
export async function shellData() {
  const actor = await pageActor();
  const companies = await companiesForActor(actor);
  return {
    actor,
    user: { name: actor.name, nameAr: actor.nameAr, email: actor.email, isFounder: actor.isFounder },
    companies: topBarCompanies(companies),
  };
}
