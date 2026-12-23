import { z } from "zod";
import { companyApi, readJson } from "@/server/http";
import { convertLead } from "@/server/services/crm";

const schema = z.object({ value: z.coerce.number().min(0).optional(), pipelineId: z.string().optional() });

export const POST = companyApi(async ({ req, ctx, params }) => convertLead(ctx, params.id, schema.parse(await readJson(req))));
