import { companyApi, readJson } from "@/server/http";
import { createCustomField, listCustomFields } from "@/server/services/crm";

export const GET = companyApi(async ({ req, ctx }) => listCustomFields(ctx, req.nextUrl.searchParams.get("entity") ?? undefined));
export const POST = companyApi(async ({ req, ctx }) => createCustomField(ctx, await readJson(req)));
