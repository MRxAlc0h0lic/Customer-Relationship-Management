import { z } from "zod";
import { api, readJson } from "@/server/http";
import { resetPassword } from "@/server/services/founder";

const schema = z.object({ password: z.string().optional() });

export const POST = api(async ({ req, actor, params }) => resetPassword(actor, params.id, schema.parse(await readJson(req))));
