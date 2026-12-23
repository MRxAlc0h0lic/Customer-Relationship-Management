import { api } from "@/server/http";
import { listCompanyProfiles } from "@/server/services/company-profile";

export const GET = api(async ({ actor }) => listCompanyProfiles(actor));
