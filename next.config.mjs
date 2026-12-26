/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // geolocation=(self): web clock-in inside an office geofence needs the browser location.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
];

// Full app (Vercel): server rendering, API routes, middleware, Prisma, real sign-in and RBAC.
const nextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

// Static preview (GitHub Pages), only when STATIC_EXPORT=true: a separate route tree made of the
// *.static.tsx files (pageExtensions), so no API route, middleware, server page or Prisma code is
// part of that build. Pages reuse the client components against an in-browser demo API (src/demo).
const basePath = process.env.PAGES_BASE_PATH ?? "/Customer-Relationship-Management";
const staticConfig = {
  output: "export",
  // Two entries on purpose: a one-item list reaches the app loader as a bare string without its dot.
  pageExtensions: ["static.tsx", "static.ts"],
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  env: { NEXT_PUBLIC_STATIC_EXPORT: "true", NEXT_PUBLIC_BASE_PATH: basePath },
  // Separate build cache, so a preview build never overwrites the full app's .next; the site itself
  // is written to out/.
  distDir: ".next-static",
};

export default process.env.STATIC_EXPORT === "true" ? staticConfig : nextConfig;
