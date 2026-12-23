import { companyApi, readJson } from "@/server/http";
import { deletePipeline, savePipeline } from "@/server/services/crm";

export const PUT = companyApi(async ({ req, ctx, params }) => savePipeline(ctx, await readJson(req), params.id));
export const DELETE = companyApi(async ({ ctx, params }) => deletePipeline(ctx, params.id));
