import { api, companiesForActor } from "@/server/http";

export const GET = api(async ({ actor }) => ({
  id: actor.id,
  email: actor.email,
  name: actor.name,
  isFounder: actor.isFounder,
  companies: (await companiesForActor(actor)).map((c) => ({ id: c.id, slug: c.slug, name: c.name, role: c.role, suspended: c.suspended })),
}));
