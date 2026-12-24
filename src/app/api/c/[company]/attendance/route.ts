import { companyApi } from "@/server/http";
import { myAttendance } from "@/server/services/attendance";

/** The signed-in person's (global) attendance, opened from this workspace (its rules / default tag). */
export const GET = companyApi(async ({ ctx }) => myAttendance(ctx.actor, ctx));
