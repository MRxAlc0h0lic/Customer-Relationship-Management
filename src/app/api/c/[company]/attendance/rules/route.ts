import { companyApi, readJson } from "@/server/http";
import { updateRules } from "@/server/services/attendance";

export const PUT = companyApi(async ({ req, ctx }) => updateRules(ctx, await readJson(req)));
