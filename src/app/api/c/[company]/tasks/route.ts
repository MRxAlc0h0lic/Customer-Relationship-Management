import { companyApi } from "@/server/http";
import { asBucket, listTasks, type LinkField } from "@/server/services/tasks";

export const GET = companyApi(async ({ req, ctx }) => {
  const sp = req.nextUrl.searchParams;
  const link = sp.get("link")?.split(":");
  return listTasks(ctx, {
    bucket: asBucket(sp.get("bucket")),
    tzOffset: Number(sp.get("tz") ?? 0),
    assignee: sp.get("assignee") ?? undefined,
    priority: sp.get("priority") ?? undefined,
    q: sp.get("q") ?? undefined,
    link: link?.length === 2 ? { field: link[0] as LinkField, id: link[1] } : undefined,
    limit: sp.get("limit") ? Number(sp.get("limit")) : undefined,
  });
});
