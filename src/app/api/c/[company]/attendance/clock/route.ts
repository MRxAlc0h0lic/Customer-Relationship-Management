import { companyApi, readJson } from "@/server/http";
import { assertRate } from "@/server/auth/rate-limit";
import { clock } from "@/server/services/attendance";

/** POST { action: "in"|"out", method, response?, deviceId?, geo?, notes? } */
export const POST = companyApi(async ({ req, ctx }) => {
  assertRate(`clock:${ctx.actor.id}`, 10, 60_000);
  return clock(ctx, await readJson(req), { origin: req.headers.get("origin"), userAgent: req.headers.get("user-agent") });
});
