import { companyApi } from "@/server/http";
import { exportRows } from "@/server/services/import-export";

export const GET = companyApi(async ({ req, ctx, params }) => {
  const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const out = await exportRows(ctx, params.entity, format);
  const name = `${ctx.company.slug}-${params.entity}-${new Date().toISOString().slice(0, 10)}.${out.ext}`;
  return new Response(new Uint8Array(out.body), {
    headers: { "Content-Type": out.contentType, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
});
