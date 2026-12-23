import { companyApi, readJson } from "@/server/http";
import { deleteRecord, getRecord, updateRecord } from "@/server/services/resource";

export const GET = companyApi(async ({ ctx, params }) => getRecord(ctx, params.resource, params.id));
export const PATCH = companyApi(async ({ req, ctx, params }) => updateRecord(ctx, params.resource, params.id, await readJson(req)));
export const DELETE = companyApi(async ({ req, ctx, params }) => deleteRecord(ctx, params.resource, params.id, { hard: req.nextUrl.searchParams.get("hard") === "1" }));
