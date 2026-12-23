import { companyApi, readJson } from "@/server/http";
import { revokeMember, updateMember } from "@/server/services/company-access";

export const PATCH = companyApi(async ({ req, ctx, params }) => updateMember(ctx, params.userId, await readJson(req)));
export const DELETE = companyApi(async ({ ctx, params }) => revokeMember(ctx, params.userId));
