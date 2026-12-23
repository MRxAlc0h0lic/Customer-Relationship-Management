import { companyApi } from "@/server/http";
import { dailyBoard } from "@/server/services/attendance";

/** Company-wide attendance for ?date=YYYY-MM-DD (company admins and founders). */
export const GET = companyApi(async ({ req, ctx }) => dailyBoard(ctx, req.nextUrl.searchParams.get("date") ?? undefined));
