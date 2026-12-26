# Plan B visual identity and UI for Control Tower

Date: 2026-12-26 · Status: awaiting approval

## Intent

The owner wants Control Tower to look and feel like the group's existing Plan B asset system at
https://hr.plan-b-eg.space/: the same visual identity, the same interactive feel, and the same UI
layout. It should read as one product family with that system. Every existing feature stays as it is.
That covers RBAC, tenant isolation, AR/EN, import and export, attendance, and the static GitHub Pages
preview.

## Reference: what the Plan B system looks like

Values come from the reference page's inline CSS.

- **Palette (dark, forced).** Page `#0c1220`. Card is glass, `rgba(255,255,255,.06)` with a
  `rgba(255,255,255,.10)` border. Solid card `#161d2c`. Text `#eef2f8`, muted text `#9aa6ba`, soft
  hover `rgba(255,255,255,.07)`. Brand blue `#0b3a82`, teal `#0e9f8f`, bright blue `#2563eb`.
- **Type.** IBM Plex Sans Arabic (400/500/600/700) from Google Fonts, 16px/1.6, RTL first.
- **Shell.** One large rounded glass frame (radius 30px, `blur(24px)`, max width 1500px), centred on
  the page, with three columns:
  - a 250px sidebar (`rgba(10,15,26,.55)`) with icon items: a 24–30px rounded icon tile, a label and
    a count pill;
  - the main content;
  - a 330px right-hand activity and notifications feed.
- **KPI tiles.** A three-column grid of big tiles, each with a pastel tint (`--tc`) and dark text.
  Radius 22px, min height 150px. They lift 3px with a shadow on hover. Clicking a tile filters the list.
- **Bar panels.** Glass panels (radius 22px) with horizontal bars in a teal→blue gradient
  (`#0e9f8f → #2b8bd9`). Clicking a bar filters the list and scrolls to it.
- **Filters and table.** A filter row in a rounded glass box (radius 18px). The table ("ledger") has
  muted header cells and soft row hover. A selected row gets a teal tint `rgba(14,159,143,.12)`, and
  checkboxes use the teal accent.
- **Status chips.** Pills with a coloured dot, background `color-mix(var(--c) 22%)`.
- **Buttons.** Radius 10px, min height 44px, weight 600. Primary is brand blue, accent is teal.
  Focus ring is 3px of brand blue at 45%.
- **Login.** A full-screen dark stage with:
  - three animated blurred aurora blobs (teal, blue, grey);
  - twinkling dots and a slowly rotating 3D glass cube with a teal edge;
  - a dashed ring and a glass "orb" icon tile;
  - a centred glass card (max 420px) with the logo floating in, a heading, fields, "keep me signed
    in" and a primary button.

  The card animates in (`cardIn`). Animations are turned off under reduced motion.

## Goals

- Same palette, typography, radii, glass surfaces and motion as the reference, across every page.
- The same layout: the glass shell with a sidebar, main content and an activity feed; KPI tiles; bar
  panels; a filter box; ledger tables; chips.
- The same interactions: clicking a KPI tile or a bar filters the page's list; tiles and rows have
  hover lift and tint; dialogs and drawers are styled as glass.
- The login page and the public company launcher get the animated stage and the glass card.

## Non-goals

- No change to data, APIs, permissions, the Prisma schema or business rules.
- No copying of the reference's code or of its asset-management features.
- No new modules.

## Anti-goals (a failure even if it works)

- Any page that loses data or actions it shows today, or shows data a role can't see today.
- Motion that makes the app slow on the office PCs, or that ignores `prefers-reduced-motion`.
- Broken RTL/LTR, or English mode looking broken.
- The static GitHub Pages preview no longer building.

## Approaches considered

1. **Rebuild the UI layer on the existing code (chosen).** New theme tokens, a new shell, a new login
   stage, and restyled shared components. Everything underneath stays. This is the most work, but it
   is the only option that gives the same UI and keeps every feature.
2. **Port the reference site's code.** That site is a single vanilla-JS page on Supabase, built for
   asset management. Porting it would mean rewriting every CRM screen and dropping the Next.js
   structure and RBAC. Rejected.
3. **Change only colours and fonts, and add an animated login.** Quick, but it keeps today's top-bar
   layout, so it isn't the same UI. Rejected by the owner, who asked for the same UI.

## Design

**Theme tokens** (`tailwind.config.ts`, `src/app/globals.css`). Replace the graphite ink scale and
the accent with the reference palette: page, glass card, solid card, line, soft, text, muted, brand,
teal and blue. Classes keep their names (`ink-*`, `accent`, `panel`, `btn`, `input`, `badge`), so
every page picks the change up. Add the shared component classes: `glass`, `kpi-tile`, `bar-row`,
`chip`, `ledger` and `filter-box`. Load IBM Plex Sans Arabic for both languages, with Inter as the
Latin fallback.

**Shell** (`src/app/(app)/layout.tsx`, `src/components/top-bar.tsx`, the company and control-tower
layouts, `company-nav.tsx`).
- One rounded glass frame with a sidebar and the main content.
- The sidebar holds:
  - the brand block (logo or wordmark, then the company name with its colour dot, its badges and the
    user's role);
  - the workspace switcher;
  - nav items as icon tiles with labels and count pills (counts only where they are already cheap to
    get; otherwise none);
  - a footer with language, theme, the user menu and sign out.
- Today's top bar folds into the sidebar and into a slim page header that shows the title, the
  tagline and the main actions.
- On phones the sidebar becomes a slide-in drawer opened from a menu button.

**Activity feed (right column).** Shown on the company dashboard and on the Founder overview only, at
widths of 1280px and up. It lists recent audit entries and due follow-ups and tasks, from data those
pages already load or can read with the current RBAC. On other pages the main content takes the full
width.

**Dashboards** (company `page.tsx`, `control-tower/page.tsx`, `tower-overview.tsx`). The KPI row
becomes pastel tiles, with each company's main figure first. The existing breakdowns become bar panels
with the gradient bars. Clicking a tile or a bar links to the matching list with its filter in the
URL, using the query parameters the list pages already accept.

**Lists and tables** (`resource-table.tsx`, `resource-page.tsx`, `tasks-board.tsx`, `kanban.tsx`).
Filters sit in a glass filter box. Tables use the ledger style, with a teal selection tint and chips
for status and stage. Kanban columns become glass panels.

**Forms, dialogs and drawers** (`record-drawer.tsx`, `record-form.tsx`, `ui.tsx`,
`auth-forms.tsx`). Glass surfaces, 10px buttons with 44px height, and the teal focus ring.

**Login and launcher** (`src/app/login`, `src/app/page.tsx`, `auth-forms.tsx`). A new `AuthStage`
component draws the aurora blobs, dots, cube, ring and orb with CSS only (no canvas, no library).
The sign-in card and the six launcher cards sit on it. All animation stops under
`prefers-reduced-motion`. On small screens the stage draws less, as the reference does: one cube and
fewer dots.

**Light mode.** Kept, because the app has a theme switch today. Dark is the default. The light theme
uses the same brand blue, teal and radii on light surfaces.

**Static preview** (`*.static.tsx`, `src/demo`). It must keep building, so the static layouts get the
same shell.

## Constraints

- Next.js 15 App Router, Tailwind and the existing token setup. No new UI framework.
- The CSS-only motion is limited to transform and opacity, so it stays cheap.
- Every string goes through the existing i18n (`src/lib/i18n.ts`), in both AR and EN.

## Decided by the owner

- The whole system, not only the login page.
- The same visual identity, the same interactive feel and the same UI as hr.plan-b-eg.space.
- Approach 1.

## Calls I made (the owner can override)

- Dark is the default and light mode stays.
- The right-hand activity feed appears only on the dashboards.
- **Logo.** The reference shows an uploaded Plan B logo. Until the owner sends the logo file, the
  sidebar and the login card show a wordmark: "Control Tower" with the active company's colour.
- Each company keeps its own colour, as an accent dot and on the main KPI tile.

## Left to the builder

- The exact pastel tints for KPI tiles, the icon glyphs, and the animation timings within the
  reference's style.
- Breaking the work into steps; the tests and checks run after each step.
