import { api } from "@/server/http";
import { allContracts } from "@/server/services/contracts";

export const GET = api(async ({ req, actor }) =>
  allContracts(actor, { status: req.nextUrl.searchParams.get("status") ?? undefined, type: req.nextUrl.searchParams.get("type") ?? undefined }),
);
