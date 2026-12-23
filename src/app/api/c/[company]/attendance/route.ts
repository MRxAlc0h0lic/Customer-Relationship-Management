import { companyApi } from "@/server/http";
import { myAttendance } from "@/server/services/attendance";

/** The signed-in user's attendance state in this company. */
export const GET = companyApi(async ({ ctx }) => myAttendance(ctx));
