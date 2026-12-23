import { api } from "@/server/http";
import { listAllInvites } from "@/server/services/company-access";

export const GET = api(async ({ actor }) => listAllInvites(actor));
