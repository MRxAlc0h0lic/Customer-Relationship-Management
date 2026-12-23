import { api, readJson } from "@/server/http";
import { removeMembership, upsertMembership } from "@/server/services/founder";

export const PUT = api(async ({ req, actor, params }) => upsertMembership(actor, params.id, params.companyId, await readJson(req)));
export const DELETE = api(async ({ actor, params }) => removeMembership(actor, params.id, params.companyId));
