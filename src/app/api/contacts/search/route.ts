import { api } from "@/server/http";
import { searchGlobalContacts } from "@/server/services/contacts";

export const GET = api(async ({ req, actor }) => searchGlobalContacts(actor, req.nextUrl.searchParams.get("q") ?? ""));
