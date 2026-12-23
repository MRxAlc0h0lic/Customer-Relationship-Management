import { companyApi, readJson } from "@/server/http";
import { savePipeline } from "@/server/services/crm";

export const POST = companyApi(async ({ req, ctx }) => savePipeline(ctx, await readJson(req)));
