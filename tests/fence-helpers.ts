import { db } from "@/server/db";

// Office fence used by the real deployment (owner's laptop location).
export const OFFICE = { lat: 29.9676043, lng: 31.2504469, radius: 150 };

/** Clears every company's fence, then fences only `slug` (or none). */
export async function setFence(slug: string | null) {
  await db.company.updateMany({ data: { officeLat: null, officeLng: null, allowedGeoRadiusM: null } });
  if (slug) await db.company.update({ where: { slug }, data: { officeLat: OFFICE.lat, officeLng: OFFICE.lng, allowedGeoRadiusM: OFFICE.radius } });
}
