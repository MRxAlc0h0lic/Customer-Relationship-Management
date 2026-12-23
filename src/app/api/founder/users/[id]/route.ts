import { api, readJson } from "@/server/http";
import { deleteUser, updateUser } from "@/server/services/founder";

export const PATCH = api(async ({ req, actor, params }) => updateUser(actor, params.id, await readJson(req)));
export const DELETE = api(async ({ actor, params }) => deleteUser(actor, params.id));
