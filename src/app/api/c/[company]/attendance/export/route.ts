import { companyApi } from "@/server/http";
import { exportCsv } from "@/server/services/attendance";

/** CSV of attendance logs for ?from=&to= (YYYY-MM-DD, inclusive). */
export const GET = companyApi(async ({ req, ctx }) => {
  const sp = req.nextUrl.searchParams;
  const { filename, body } = await exportCsv(ctx, sp.get("from") ?? undefined, sp.get("to") ?? undefined);
  return new Response(body, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" },
  });
});
