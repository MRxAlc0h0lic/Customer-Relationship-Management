import { companyApi } from "@/server/http";
import { deleteCustomField } from "@/server/services/crm";

export const DELETE = companyApi(async ({ ctx, params }) => deleteCustomField(ctx, params.id));
