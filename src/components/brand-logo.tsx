"use client";
import { useState } from "react";
import { brandAsset, publicUrl } from "@/lib/brand-assets";

/**
 * A company logo on a navy tile (in both themes: some logos have white lettering). Falls back to the
 * company's initial in its colour while public/brands/<slug>.png has not been added yet.
 */
export function BrandLogo({ slug, size = 40, className = "", decorative = false }: { slug: string; size?: number; className?: string; decorative?: boolean }) {
  const b = brandAsset(slug);
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, ["--tc" as string]: b?.color ?? "#2563eb" };
  return (
    <span className={`brand-tile ${className}`} style={style} aria-hidden={decorative || undefined}>
      {b && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- tiny static asset; works in the static export too
        <img src={publicUrl(b.logo)} alt={decorative ? "" : b.name} width={size} height={size} draggable={false} onError={() => setFailed(true)} />
      ) : (
        <span className="brand-initial" style={{ fontSize: size * 0.45 }}>{(b?.name ?? slug).charAt(0).toUpperCase()}</span>
      )}
    </span>
  );
}
