# Company logos, per-company accents and logo loaders

Date: 2026-12-26 · Approved by the owner, who also said to merge everything into main ("ادمج").

## What and why

The real company logos appear in the CRM:
- each company workspace and its sign-in page carry that company's logo and colour;
- the generic loading text becomes a loader made of the company logos.

The launcher `/` stays balanced across all six companies.

## Decisions

- **Assets.** The logos live at `public/brands/<slug>.png`, 512 px, shrunk from 1254 px / about 1 MB.
  - Plan B, Vibes and Lead Organization are supplied.
  - Pixel Studio, Lead Events and HIS (slug `his`) are open slots: dropping `public/brands/<slug>.png`
    in shows the logo with no code change. Until then the tile shows the company's initial in its
    colour, through an `<img onError>` fallback.
- **Manifest.** `src/lib/brand-assets.ts` lists all six slugs, their names, colours and logo paths.
  Paths are prefixed with `NEXT_PUBLIC_BASE_PATH` so the static preview works.
- **Tile.** A logo always sits on a navy tile, in light mode too, because the Plan B lettering is
  white.
- **Workspace accents.**
  - The sidebar brand panel shows the company logo.
  - The shell frame gets a thin company-colour top edge.
  - The sign-in and sign-up pages for `?company=` show that logo in place of the generic orb.
- **`<CompanyLogoLoader slug? label? />`.**
  - With a slug, or inside `/c/<slug>`, it shows that logo breathing.
  - Otherwise it cross-fades through the six logos.
  - Under `prefers-reduced-motion` the logo is static.
  - It is `role="status"`, with the label read by screen readers.
- **Where the loader appears.**
  - New `loading.tsx` files for the company workspace, the Control Tower, `/tasks` and `/attendance`.
  - It replaces the "Loading…" text in the tables, kanban, tasks board, attendance panel, access admin
    and preview boot screen.
- **Fix found along the way.** The `Permissions-Policy` header blocked browser geolocation
  (`geolocation=()`), so web clock-in inside a geofence could never succeed. It becomes
  `geolocation=(self)`.
- **Merge.** `planb-visual-identity`, `mobile-attendance` and this work merge into `main` and are pushed
  after typecheck, tests and build pass.

## Not done

- The sites named as inspiration were not copied. The accents use each company's existing colour.
