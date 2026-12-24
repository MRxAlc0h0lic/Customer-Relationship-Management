import { api } from "@/server/http";
import { removeCredential } from "@/server/services/attendance";

export const DELETE = api(async ({ actor, params }) => removeCredential(actor, params.id, null));
