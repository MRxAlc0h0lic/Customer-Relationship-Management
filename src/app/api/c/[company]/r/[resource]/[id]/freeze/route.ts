import { z } from "zod";
import { companyApi, readJson } from "@/server/http";
import { setFrozen } from "@/server/services/resource";

const schema = z.object({ frozen: z.boolean() });

export const POST = companyApi(async ({ req, ctx, params }) => setFrozen(ctx, params.resource, params.id, schema.parse(await readJson(req)).frozen));
