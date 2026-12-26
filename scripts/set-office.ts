/**
 * Sets the office location and geofence radius on every company (one audit row per company).
 *   npx tsx scripts/set-office.ts <lat> <lng> <radiusM>
 * Each company's location stays editable afterwards in its attendance rules.
 */
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

if (existsSync(".env")) process.loadEnvFile(".env");

const [lat, lng, radius] = process.argv.slice(2).map(Number);
if (![lat, lng, radius].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || radius < 10 || radius > 100_000 || !Number.isInteger(radius)) {
  console.error("usage: npx tsx scripts/set-office.ts <lat> <lng> <radiusM 10..100000>");
  process.exit(1);
}

const db = new PrismaClient();
(async () => {
  const companies = await db.company.findMany({ orderBy: { createdAt: "asc" } });
  for (const c of companies) {
    await db.$transaction([
      db.company.update({ where: { id: c.id }, data: { officeLat: lat, officeLng: lng, allowedGeoRadiusM: radius } }),
      db.auditLog.create({
        data: {
          actorId: null,
          companyId: c.id,
          action: "attendance_rules",
          entity: "companies",
          entityId: c.id,
          before: { officeLat: c.officeLat, officeLng: c.officeLng, allowedGeoRadiusM: c.allowedGeoRadiusM },
          after: { officeLat: lat, officeLng: lng, allowedGeoRadiusM: radius, via: "scripts/set-office.ts" },
        },
      }),
    ]);
    console.log(`${c.name}: office ${lat}, ${lng} · ${radius} m`);
  }
  await db.$disconnect();
})();
