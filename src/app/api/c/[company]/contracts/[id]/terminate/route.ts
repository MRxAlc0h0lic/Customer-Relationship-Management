import { companyApi, readJson } from "@/server/http";
import { terminateContract } from "@/server/services/contracts";

export const POST = companyApi(async ({ req, ctx, params }) => terminateContract(ctx, params.id, await readJson(req)));
