import { companyApi } from "@/server/http";
import { importHistory } from "@/server/services/import-export";

export const GET = companyApi(async ({ ctx }) => importHistory(ctx));
