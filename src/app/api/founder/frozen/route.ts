import { api } from "@/server/http";
import { frozenRecords } from "@/server/services/founder";

export const GET = api(async ({ actor }) => frozenRecords(actor));
