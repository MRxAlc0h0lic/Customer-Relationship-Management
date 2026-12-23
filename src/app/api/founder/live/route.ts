import { api } from "@/server/http";
import { liveUsers } from "@/server/services/founder";

export const GET = api(async ({ actor }) => liveUsers(actor));
