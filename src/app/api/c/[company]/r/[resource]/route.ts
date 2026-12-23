import { companyApi, readJson } from "@/server/http";
import { createRecord, listRecords } from "@/server/services/resource";

export const GET = companyApi(async ({ req, ctx, params }) => {
  const sp = req.nextUrl.searchParams;
  const filters: Record<string, string> = {};
  for (const [k, v] of sp.entries()) if (k.startsWith("f.")) filters[k.slice(2)] = v;
  return listRecords(ctx, params.resource, {
    q: sp.get("q") ?? undefined,
    page: sp.get("page") ? Number(sp.get("page")) : undefined,
    pageSize: sp.get("pageSize") ? Number(sp.get("pageSize")) : undefined,
    cursor: sp.get("cursor") ?? undefined,
    createdFrom: sp.get("from") ?? undefined,
    createdTo: sp.get("to") ?? undefined,
    skipCount: sp.get("count") === "0",
    sort: sp.get("sort") ?? undefined,
    dir: sp.get("dir") === "asc" ? "asc" : "desc",
    includeDeleted: sp.get("deleted") === "1",
    filters,
  });
});

export const POST = companyApi(async ({ req, ctx, params }) => createRecord(ctx, params.resource, await readJson(req)));
