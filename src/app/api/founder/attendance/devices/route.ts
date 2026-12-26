import { api } from "@/server/http";
import { founderDevices } from "@/server/services/attendance";

/** Enrolled fingerprints of everyone in the group (founders only). */
export const GET = api(async ({ actor }) => founderDevices(actor));
