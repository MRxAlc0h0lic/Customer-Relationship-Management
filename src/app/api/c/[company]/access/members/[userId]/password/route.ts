import { companyApi, readJson } from "@/server/http";
import { setMemberPassword } from "@/server/services/company-access";

export const POST = companyApi(async ({ req, ctx, params }) => setMemberPassword(ctx, params.userId, await readJson(req)));
