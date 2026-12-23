import { companyApi } from "@/server/http";
import { listMembers } from "@/server/services/crm";

export const GET = companyApi(async ({ ctx }) => listMembers(ctx));
