import { api, readJson } from "@/server/http";
import { overrideLog } from "@/server/services/attendance";

/** Founder adjustment of a shift (times / notes); marks it MANUAL_OVERRIDE and audits before/after. */
export const PATCH = api(async ({ req, actor, params }) => overrideLog(actor, params.id, await readJson(req)));
