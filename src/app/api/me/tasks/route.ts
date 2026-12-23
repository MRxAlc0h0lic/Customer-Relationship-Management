import { api } from "@/server/http";
import { asBucket, listMyTasks } from "@/server/services/tasks";

export const GET = api(async ({ req, actor }) => {
  const sp = req.nextUrl.searchParams;
  return listMyTasks(actor, { bucket: asBucket(sp.get("bucket")), tzOffset: Number(sp.get("tz") ?? 0), limit: sp.get("limit") ? Number(sp.get("limit")) : undefined });
});
