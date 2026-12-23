import { api, readJson } from "@/server/http";
import { setCompanyPaused } from "@/server/services/founder";

export const POST = api(async ({ req, actor, params }) => setCompanyPaused(actor, params.id, await readJson(req)));
