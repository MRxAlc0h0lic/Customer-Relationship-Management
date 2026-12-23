import { api } from "@/server/http";
import { exportCompanyProfiles } from "@/server/services/company-profile";

export const GET = api(async ({ req, actor }) => {
  const format = req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const out = await exportCompanyProfiles(actor, format);
  const name = `company-profiles-${new Date().toISOString().slice(0, 10)}.${out.ext}`;
  return new Response(new Uint8Array(out.body), {
    headers: { "Content-Type": out.contentType, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
});
