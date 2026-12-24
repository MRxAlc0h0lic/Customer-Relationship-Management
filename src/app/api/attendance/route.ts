import { api } from "@/server/http";
import { myAttendance } from "@/server/services/attendance";

/** The signed-in person's attendance across all companies (no workspace context). */
export const GET = api(async ({ actor }) => myAttendance(actor, null));
