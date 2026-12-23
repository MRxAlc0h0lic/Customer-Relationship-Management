import { api, readJson } from "@/server/http";
import { founderMonitor, manualEntry } from "@/server/services/attendance";

/** Cross-company attendance for ?date=YYYY-MM-DD (founders only). */
export const GET = api(async ({ req, actor }) => founderMonitor(actor, req.nextUrl.searchParams.get("date") ?? undefined));

/** Manual shift entry for a member (founders only, audited). */
export const POST = api(async ({ req, actor }) => manualEntry(actor, await readJson(req)));
