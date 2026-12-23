import { api, readJson } from "@/server/http";
import { updateCompanyProfile } from "@/server/services/company-profile";

export const PATCH = api(async ({ req, actor, params }) => updateCompanyProfile(actor, params.id, await readJson(req)));
