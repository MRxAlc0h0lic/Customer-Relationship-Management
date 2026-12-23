import { companyApi } from "@/server/http";
import { restoreRecord } from "@/server/services/resource";

export const POST = companyApi(async ({ ctx, params }) => restoreRecord(ctx, params.resource, params.id));
