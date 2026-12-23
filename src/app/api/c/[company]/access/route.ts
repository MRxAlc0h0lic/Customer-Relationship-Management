import { companyApi, readJson } from "@/server/http";
import { grantAccess, listCompanyAccess } from "@/server/services/company-access";

export const GET = companyApi(async ({ ctx }) => listCompanyAccess(ctx));
/** Allowlist an email: existing accounts get the membership now, new emails get a sign-up invite. */
export const POST = companyApi(async ({ req, ctx }) => grantAccess(ctx, await readJson(req)));
