import { companyApi, readJson } from "@/server/http";
import { createContact, listContacts } from "@/server/services/contacts";

export const GET = companyApi(async ({ req, ctx }) => {
  const sp = req.nextUrl.searchParams;
  return listContacts(ctx, {
    q: sp.get("q") ?? undefined,
    page: sp.get("page") ? Number(sp.get("page")) : undefined,
    pageSize: sp.get("pageSize") ? Number(sp.get("pageSize")) : undefined,
    relationship: sp.get("f.relationship") ?? undefined,
    cursor: sp.get("cursor") ?? undefined,
    createdFrom: sp.get("from") ?? undefined,
    createdTo: sp.get("to") ?? undefined,
    skipCount: sp.get("count") === "0",
  });
});
export const POST = companyApi(async ({ req, ctx }) => createContact(ctx, await readJson(req)));
