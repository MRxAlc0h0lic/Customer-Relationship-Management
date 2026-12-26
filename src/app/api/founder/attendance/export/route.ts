import { api } from "@/server/http";
import { founderLogsCsv } from "@/server/services/attendance";

/** CSV of the group-wide shift log with the same filters as /logs (founders only, audited). */
export const GET = api(async ({ req, actor }) => {
  const { filename, body } = await founderLogsCsv(actor, Object.fromEntries(req.nextUrl.searchParams));
  return new Response(body, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" },
  });
});
