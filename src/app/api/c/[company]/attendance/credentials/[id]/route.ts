import { companyApi } from "@/server/http";
import { removeCredential } from "@/server/services/attendance";

export const DELETE = companyApi(async ({ ctx, params }) => removeCredential(ctx, params.id));
