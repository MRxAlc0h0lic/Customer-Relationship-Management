import { companyApi } from "@/server/http";
import { companyDashboard } from "@/server/services/dashboard";

export const GET = companyApi(async ({ ctx }) => companyDashboard(ctx));
