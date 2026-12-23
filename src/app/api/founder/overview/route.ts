import { api } from "@/server/http";
import { controlTower } from "@/server/services/founder";

export const GET = api(async ({ actor }) => controlTower(actor));
