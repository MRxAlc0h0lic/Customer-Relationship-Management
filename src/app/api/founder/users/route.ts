import { api, readJson } from "@/server/http";
import { createUser, listUsers } from "@/server/services/founder";

export const GET = api(async ({ actor }) => listUsers(actor));
export const POST = api(async ({ req, actor }) => createUser(actor, await readJson(req)));
