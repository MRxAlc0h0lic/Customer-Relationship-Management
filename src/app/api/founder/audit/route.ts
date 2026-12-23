import { api } from "@/server/http";
import { globalAudit } from "@/server/services/activity-log";

export const GET = api(async ({ req, actor }) => globalAudit(actor, Object.fromEntries(req.nextUrl.searchParams)));
