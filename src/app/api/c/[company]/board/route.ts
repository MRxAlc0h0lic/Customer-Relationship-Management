import { companyApi } from "@/server/http";
import { getBoard } from "@/server/services/crm";

export const GET = companyApi(async ({ req, ctx }) => getBoard(ctx, req.nextUrl.searchParams.get("pipelineId") ?? undefined));
