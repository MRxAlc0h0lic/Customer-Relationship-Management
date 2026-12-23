import { companyApi } from "@/server/http";
import { revokeInvite } from "@/server/services/company-access";

export const DELETE = companyApi(async ({ ctx, params }) => revokeInvite(ctx, params.id));
