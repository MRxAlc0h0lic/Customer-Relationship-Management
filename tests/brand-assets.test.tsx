import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { BRAND_ASSETS, brandAsset } from "@/lib/brand-assets";
import { COMPANY_META } from "@/lib/companies";
import { CompanyLogoLoader } from "@/components/company-logo-loader";

describe("company brand assets", () => {
  it("has one entry per company, each pointing at public/brands/<slug>.png", () => {
    const slugs = Object.values(COMPANY_META).map((m) => m.slug).sort();
    expect(BRAND_ASSETS.map((b) => b.slug).sort()).toEqual(slugs);
    for (const b of BRAND_ASSETS) expect(b.logo).toBe(`/brands/${b.slug}.png`);
    expect(BRAND_ASSETS.filter((b) => b.light).map((b) => b.slug).sort()).toEqual(["his", "lead-events"]);
  });

  it("the supplied logos exist on disk", () => {
    for (const slug of ["plan-b", "vibes", "lead-organization", "pixel-studio", "lead-events", "his", "lead-group"]) {
      expect(readFileSync(path.resolve(__dirname, "..", "public/brands", `${slug}.png`)).subarray(1, 4).toString()).toBe("PNG");
    }
  });

  it("unknown slugs have no asset", () => {
    expect(brandAsset("nope")).toBeUndefined();
  });
});

describe("CompanyLogoLoader", () => {
  it("shows only the given company's logo for a workspace", () => {
    const html = renderToStaticMarkup(<CompanyLogoLoader slug="plan-b" label="Loading…" />);
    expect(html).toContain('role="status"');
    expect(html).toContain("/brands/plan-b.png");
    expect(html.match(/<img/g)?.length).toBe(1);
    expect(html).toContain("Loading…");
  });

  it("cycles through all six logos when no company is active", () => {
    const html = renderToStaticMarkup(<CompanyLogoLoader label="Loading…" />);
    expect(html.match(/<img/g)?.length).toBe(6);
  });
});

describe("BrandLogo fallback", () => {
  it("detects an image that already failed before hydration (onError is not replayed)", () => {
    const src = readFileSync(path.resolve(__dirname, "..", "src/components/brand-logo.tsx"), "utf8");
    expect(src).toMatch(/naturalWidth === 0/);
  });
});

describe("browser location", () => {
  it("the site may ask for geolocation (web clock-in inside a geofence needs it)", () => {
    const cfg = readFileSync(path.resolve(__dirname, "..", "next.config.mjs"), "utf8");
    expect(cfg).toMatch(/geolocation=\(self\)/);
  });
});
