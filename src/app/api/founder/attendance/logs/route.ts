import { api } from "@/server/http";
import { founderLogs } from "@/server/services/attendance";

/** Group-wide shift log: ?from=&to=&company=<id|none>&q=&status=&method= (founders only). */
export const GET = api(async ({ req, actor }) => founderLogs(actor, Object.fromEntries(req.nextUrl.searchParams)));
