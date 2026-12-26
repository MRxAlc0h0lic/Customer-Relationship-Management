import { COMPANY_META } from "./companies";

/**
 * Company logo manifest. Every company has a slot at public/brands/<slug>.png:
 *   plan-b, vibes, lead-organization — supplied
 *   pixel-studio, lead-events, his   — open slots: drop the PNG in (square, transparent, ≥512 px)
 *                                      and it shows up with no code change; until then the tile
 *                                      shows the company initial in its colour.
 */
export type BrandAsset = { slug: string; name: string; color: string; logo: string };

export const BRAND_ASSETS: BrandAsset[] = Object.values(COMPANY_META).map((m) => ({ slug: m.slug, name: m.name, color: m.color, logo: `/brands/${m.slug}.png` }));

export const brandAsset = (slug: string | null | undefined) => BRAND_ASSETS.find((b) => b.slug === slug);

/** Public URL of a file in public/ (the static preview is served under a base path). */
export const publicUrl = (p: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${p}`;
