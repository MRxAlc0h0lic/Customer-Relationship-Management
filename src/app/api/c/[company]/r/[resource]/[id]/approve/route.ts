import { z } from "zod";
import { companyApi, readJson } from "@/server/http";
import { setApproval } from "@/server/services/resource";
import { badRequest } from "@/server/errors";

const schema = z.object({ status: z.enum(["APPROVED", "REJECTED", "PENDING"]) });

export const POST = companyApi(async ({ req, ctx, params }) => {
  if (params.resource !== "pr-campaigns" && params.resource !== "pr-pitches") throw badRequest("Approvals apply to PR campaigns and pitches");
  const { status } = schema.parse(await readJson(req));
  return setApproval(ctx, params.resource, params.id, status);
});
