import { api } from "@/server/http";
import { accessEvents } from "@/server/services/founder";

export const GET = api(async ({ req, actor }) => accessEvents(actor, { page: Number(req.nextUrl.searchParams.get("page") ?? 1) }));
