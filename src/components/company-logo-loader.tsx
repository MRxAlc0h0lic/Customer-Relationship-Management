"use client";
import { usePathname } from "next/navigation";
import { BRAND_ASSETS, brandAsset } from "@/lib/brand-assets";
import { BrandLogo } from "./brand-logo";

/**
 * Loading state made of the company logos.
 *  - In a company workspace (slug given, or the URL is /c/<slug>/…): that company's logo, breathing.
 *  - Elsewhere (launcher, Control Tower, attendance): the six logos cross-fade in turn.
 * Pure CSS animation; static under prefers-reduced-motion. Announced politely to screen readers.
 */
export function CompanyLogoLoader({ slug, label, size = 56, className = "" }: { slug?: string; label?: string; size?: number; className?: string }) {
  const pathname = usePathname() ?? "";
  const active = brandAsset(slug ?? /^\/c\/([a-z0-9-]+)/.exec(pathname)?.[1]);
  const logos = active ? [active] : BRAND_ASSETS;
  return (
    <div role="status" aria-live="polite" className={`logo-loader ${className}`}>
      <div className={`logo-loader-stage ${active ? "single" : "cycle"}`} style={{ width: size, height: size, ["--n" as string]: logos.length }}>
        {logos.map((b, i) => (
          <span key={b.slug} className="logo-loader-item" style={{ ["--i" as string]: i }}>
            <BrandLogo slug={b.slug} size={size} decorative />
          </span>
        ))}
      </div>
      {label && <span className="text-sm text-slate-400">{label}</span>}
    </div>
  );
}
