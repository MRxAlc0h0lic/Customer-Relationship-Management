import { companyApi } from "@/server/http";
import { companyAudit } from "@/server/services/activity-log";

export const GET = companyApi(async ({ req, ctx }) => companyAudit(ctx, Object.fromEntries(req.nextUrl.searchParams)));
