import { COMPANY_META } from "./companies";

/**
 * Company logo manifest. Every company has a slot at public/brands/<slug>.png:
 * (square, transparent, 512 px). A missing file falls back to the company initial in its colour, so a
 * new company's logo shows up by dropping the PNG in, with no code change.
 */
export type BrandAsset = { slug: string; name: string; color: string; logo: string; /** Light tile for logos with dark lettering. */ light: boolean };

/** Logos whose lettering is dark (navy / charcoal) and would vanish on the navy tile. */
const LIGHT_TILE = new Set(["his", "lead-events"]);

export const BRAND_ASSETS: BrandAsset[] = Object.values(COMPANY_META).map((m) => ({ slug: m.slug, name: m.name, color: m.color, logo: `/brands/${m.slug}.png`, light: LIGHT_TILE.has(m.slug) }));

export const brandAsset = (slug: string | null | undefined) => BRAND_ASSETS.find((b) => b.slug === slug);

/** Public URL of a file in public/ (the static preview is served under a base path). */
export const publicUrl = (p: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${p}`;
