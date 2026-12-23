import { companyApi, readJson } from "@/server/http";
import { renewContract } from "@/server/services/contracts";

export const POST = companyApi(async ({ req, ctx, params }) => renewContract(ctx, params.id, await readJson(req)));
