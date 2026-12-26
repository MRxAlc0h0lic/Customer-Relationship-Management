# Plan B Visual Identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle Control Tower so it has the visual identity, layout and interactive feel of hr.plan-b-eg.space: a glass shell with a sidebar, KPI tiles, bar panels and an animated login stage. Data, RBAC and features stay as they are.

**Architecture:** Theme tokens change in one place (`tailwind.config.ts` and `globals.css`), so every page picks up the palette. A new client `AppShell` replaces the `TopBar` and the per-layout `<aside>` blocks. New dashboard pieces (`KpiTile`, `BarPanel`, `ActivityFeed`) and a CSS-only `AuthStage` are built from the existing data and services. List pages read `?f.<field>=` from the URL, so clicking a tile or a bar lands on a filtered list.

**Tech Stack:** Next.js 15 App Router, React, Tailwind 3 (CSS-variable tokens), Prisma 6, Vitest (node environment, real test database).

**Spec:** `docs/superpowers/specs/2026-12-26-planb-visual-identity-design.md`

## Global Constraints

- Palette, exact values:
  - page `#0c1220`; glass card `rgba(255,255,255,.06)`; glass line `rgba(255,255,255,.10)`; solid card `#161d2c`
  - text `#eef2f8`; muted text `#9aa6ba`; soft hover `rgba(255,255,255,.07)`
  - brand `#0b3a82`; teal `#0e9f8f`; blue `#2563eb`; bar gradient `#0e9f8f → #2b8bd9`; selected row `rgba(14,159,143,.12)`
- Radii: shell 30px, panels and KPI tiles 22px, filter box 18px, buttons 10px. Buttons have a min height of 44px and weight 600.
- Font: IBM Plex Sans Arabic 400/500/600/700 from Google Fonts for both languages, with Inter, Segoe UI and system-ui as fallbacks.
- Dark is the default theme, and light mode stays available with the same brand blue, teal and radii.
- Each company keeps its own `color`: an accent dot in the sidebar and the background of the first KPI tile.
- Motion is CSS-only and animates transform and opacity only. All of it stops under `prefers-reduced-motion: reduce`.
- No changes to Prisma, APIs, RBAC or services, except the one new read-only `companyFeed` service in Task 4.
- Every new string goes into `src/lib/i18n.ts` in both AR and EN.
- `npm run typecheck`, `npm test`, `npm run build` and `npm run build:pages` must pass at the end of every task.
- The logo is a wordmark, "Control Tower", in the active company's colour, until a logo file is provided.

## Review Focus

1. **A non-admin (sales/viewer) opens a company dashboard.** The activity feed shows only their upcoming tasks and never audit entries. The test is in Task 4.
2. **A crafted URL `?f.ownerId=<other user>` or `?f.unknownField=x`.** Unknown keys are ignored. Known keys only pre-fill the filter UI, and the server-side RBAC on the list endpoint is unchanged. The test is in Task 2.
3. **Arabic RTL vs English LTR.** The sidebar sits on the start side, the drawer slides in from the start edge, and bars grow from the start. Task 3 and Task 6 have a manual check.
4. **A phone at 375px wide.** No horizontal page scroll, the sidebar becomes a drawer, and KPI tiles go to two columns. Task 3 and Task 7 have a manual check.
5. **Reduced motion is on.** The login stage is static, and tiles have no lift animation. Task 6 has a manual check.

---

### Task 1: Theme tokens, font and shared component classes

**Files:**
- Create: `src/lib/theme.ts`
- Modify: `tailwind.config.ts`, `src/app/globals.css`, `src/app/layout.tsx`
- Test: `tests/theme.test.ts`

**Interfaces:**
- Produces: `PLANB` (a const object with the palette hex/rgba strings named in Global Constraints: `page, card, cardSolid, line, soft, text, muted, brand, teal, blue, barFrom, barTo, selected`). It also produces the CSS classes `glass`, `glass-solid`, `kpi-tile`, `bar-row`, `bar-fill`, `filter-box`, `ledger`, `status-chip`, and the restyled `panel`, `btn`, `btn-primary`, `btn-accent`, `input`, `table-base`, `nav-item`.

- [ ] **Step 1: Write the failing test** `tests/theme.test.ts`:
  ```ts
  import { PLANB } from "@/lib/theme";
  it("uses the Plan B palette", () => {
    expect(PLANB.page).toBe("#0c1220");
    expect(PLANB.brand).toBe("#0b3a82");
    expect(PLANB.teal).toBe("#0e9f8f");
    expect(PLANB.blue).toBe("#2563eb");
    expect(PLANB.barTo).toBe("#2b8bd9");
  });
  ```
- [ ] **Step 2: Run the test and check that it fails.** Run `npx vitest run tests/theme.test.ts`. Expected: FAIL, because it cannot resolve `@/lib/theme`.
- [ ] **Step 3: Create `src/lib/theme.ts`** exporting `PLANB` with the Global Constraints values.
- [ ] **Step 4: Change `tailwind.config.ts`.**
  - Import `PLANB`.
  - Set `INK_DARK` to `950: PLANB.page, 900: PLANB.cardSolid, 850: "#121a2a", 800: "#1c2536", 700: "#263043", 600: "#334056", 500: "#5b6b85"`.
  - In dark mode set `NEUTRAL_DARK` 100/200 to `PLANB.text` and 400 to `PLANB.muted`.
  - Set `--c-accent` to the teal `#0e9f8f` in dark and `#0b3a82` in light. Set `--c-accent-soft` to `#2563eb`. Set `--c-on-accent` to `#ffffff`.
  - Add `brand: v("brand")` with `--c-brand: #0b3a82`.
  - Add `fontFamily.sans: ["IBM Plex Sans Arabic","Inter","Segoe UI","system-ui","sans-serif"]`.
  - Add `borderRadius: { tile: "22px", shell: "30px", box: "18px" }`.
- [ ] **Step 5: Change `src/app/globals.css`.**
  - Remove the `html[lang="ar"] body` font override.
  - `body`: page background, plus two fixed, blurred radial glows (teal top-start, blue bottom-end) on `body::before`.
  - `.glass`: `background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.10); backdrop-filter: blur(24px) saturate(1.2)`, with a solid `bg-ink-900` fallback in `html.light`.
  - `.panel`: `glass` plus `rounded-tile`.
  - `.btn`: `rounded-[10px] min-h-[44px] px-4 font-semibold`, and `.btn-sm` for dense places at 36px.
  - `.btn-primary` uses `--c-brand`, and the new `.btn-accent` uses the accent.
  - `.input`: `rounded-[10px] min-h-[44px]`, with focus `outline: 3px solid rgb(var(--c-brand)/.45)`.
  - `.kpi-tile`: `rounded-tile p-4 min-h-[150px] flex flex-col gap-2.5 text-[#151a22] transition` with `background: var(--tc)`; on hover `translateY(-3px)` and `shadow 0 14px 30px rgb(0 0 0/.35)`.
  - `.bar-row`: `grid-cols-[minmax(0,9em)_minmax(0,1fr)_auto]`. `.bar-fill`: `h-3 rounded-md` with `background: linear-gradient(90deg,#0e9f8f,#2b8bd9)` and `min-width:3px`.
  - `.filter-box`: `glass rounded-box p-2.5`.
  - `.table-base`/`.ledger`: muted header on `soft`. A row inside `[aria-selected=true]` gets `rgba(14,159,143,.12)`.
  - `.status-chip`: a pill with a `::before` 7px dot in `var(--c)` and background `color-mix(in srgb,var(--c) 22%,transparent)`.
  - Add a `@media (prefers-reduced-motion: reduce)` block that sets `animation:none` and `transition:none` on `.kpi-tile`, `.drawer` and `.auth-stage *`.
- [ ] **Step 6: Load the font in `src/app/layout.tsx`.** In `<head>`, add `preconnect` plus `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap">`. Set `<meta name="theme-color" content="#0c1220">`.
- [ ] **Step 7: Run the checks.** Run `npx vitest run tests/theme.test.ts && npm run typecheck`. Expected: PASS and no errors.
- [ ] **Step 8: Check it visually.** Run `npm run dev` and open `/c/plan-b` and `/c/plan-b/leads`. Expected: navy background, glass panels, teal accent, IBM Plex text, and nothing unreadable in light mode either.
- [ ] **Step 9: Commit.** `git add src/lib/theme.ts tailwind.config.ts src/app/globals.css src/app/layout.tsx tests/theme.test.ts && git commit -m "feat(ui): Plan B palette, font and glass component classes"`

### Task 2: List filters from the URL

**Files:**
- Create: `src/lib/list-filters.ts`
- Modify: `src/components/resource-table.tsx`
- Test: `tests/list-filters.test.ts`

**Interfaces:**
- Produces: `filtersFromParams(params: { get(name: string): string | null } | URLSearchParams, allowed: string[]): Record<string, string>`. It reads `f.<name>` for each `name` in `allowed`, trims the value, cuts it to 100 characters, and drops empty values. Tasks 4 and 5 rely on `filterHref(base: string, field: string, value: string): string`, which returns `` `${base}?f.${field}=${encodeURIComponent(value)}` ``.

- [ ] **Step 1: Write the failing tests.**
  - `filtersFromParams(new URLSearchParams("f.status=NEW&f.evil=1"), ["status","ownerId"])` returns `{ status: "NEW" }`.
  - Empty and whitespace values are dropped.
  - A 500-character value is cut to 100 characters.
  - `filterHref("/c/plan-b/leads","status","NEW & co")` returns `"/c/plan-b/leads?f.status=NEW%20%26%20co"`.
- [ ] **Step 2: Run the tests and check that they fail.** Run `npx vitest run tests/list-filters.test.ts`. Expected: FAIL with a missing module.
- [ ] **Step 3: Implement both functions** in `src/lib/list-filters.ts`.
- [ ] **Step 4: Use them in `ResourceTable`.** Seed `filters` state with `{ ...initialFilters, ...filtersFromParams(params, fields.filter(f => f.filter || f.type === "user").map(f => f.name)) }`, using the field metadata `ResourceTable` already has. Filters still go to the API exactly as user-chosen filters do today.
- [ ] **Step 5: Run the checks.** Run `npx vitest run tests/list-filters.test.ts && npm run typecheck`. Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(lists): pre-fill list filters from ?f.<field>= links"` with the three files.

### Task 3: AppShell (sidebar, mobile drawer, feed column) replaces the top bar

**Files:**
- Create: `src/components/shell/app-shell.tsx` (client), `src/components/shell/sidebar.tsx` (client), `src/components/shell/personal-shell.tsx` (server), `src/app/(app)/tasks/layout.tsx`, `src/app/(app)/attendance/layout.tsx`
- Modify: `src/app/(app)/layout.tsx`, `src/app/(app)/c/[company]/layout.tsx`, `src/app/(app)/control-tower/layout.tsx`, `src/components/company-nav.tsx`, `src/components/top-bar.tsx` (export `QuickCreate` and `useOutside`; keep `TopBarCompany` and `Wordmark`), `src/lib/i18n.ts`

**Interfaces:**
- Consumes: the `.glass`, `.nav-item` and `rounded-shell` classes from Task 1.
- Produces:
  ```ts
  type NavItem = { href: string; label: string; section?: string; icon?: string; count?: number };
  function AppShell(props: {
    user: { name: string; nameAr?: string | null; email: string; isFounder: boolean };
    companies: TopBarCompany[];
    current?: string;            // active company slug, drives the switcher + quick-create
    brand?: React.ReactNode;     // company/tower identity block at the top of the sidebar
    nav: NavItem[];
    feed?: React.ReactNode;      // right column, rendered only at ≥1280px
    children: React.ReactNode;
  }): JSX.Element
  ```
  `PersonalShell({ children })` is a server component. It loads the actor and companies the way `(app)/layout.tsx` does today and renders `AppShell` with nav items "Workspaces" (`/`), "My tasks" (`/tasks`), "Attendance" (`/attendance`) and, for founders, "Control Tower" (`/control-tower`).

- [ ] **Step 1: Build `AppShell`.**
  - Outer frame: `glass rounded-shell mx-auto my-[clamp(10px,2.5vw,32px)] max-w-[1500px] grid lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_330px]` when `feed` is set, otherwise without the third column.
  - Main area: `px-[clamp(14px,2.4vw,34px)] py-7`.
  - Below `lg`: a slim header with a menu button (`aria-expanded`, `aria-controls="app-sidebar"`) that opens the sidebar as a drawer from the inline-start edge. The drawer closes on Escape, on a backdrop click and on route change.
- [ ] **Step 2: Build `Sidebar`.**
  - Background `rgba(10,15,26,.55)`, `border-inline-end`, `sticky top-0 max-h-dvh overflow-auto`.
  - From the top: `Wordmark`, the `brand` slot, `WorkspaceSwitcher`, `QuickCreate` (when `current` is set), then the nav.
  - Footer pinned with `mt-auto`, holding `PrefControls` and `UserMenu`.
- [ ] **Step 3: Restyle `CompanyNav` items.** Each item gets a 26px rounded icon tile (`bg-white/5`), a label and an optional count pill. The active item uses `bg-white/10` and the company colour bar that exists today. Remove the `compact` variant.
- [ ] **Step 4: Wire up the layouts.**
  - `(app)/layout.tsx` keeps only `Heartbeat` and `children`.
  - The company layout renders `AppShell` with `brand` set to today's company panel (dot, badges, role), `nav` set to the existing `[...items, ...admin]`, and `current` set to the slug.
  - The control-tower layout renders `AppShell` with the founder brand block and its items, and adds icons `◱ ☝ ▣ ◉ ✓ § ❄ ⌚ ⚿` in item order.
  - `tasks/layout.tsx` and `attendance/layout.tsx` return `<PersonalShell>{children}</PersonalShell>`.
- [ ] **Step 5: Add strings** to `i18n.ts`: `shell.menu`, `shell.close`, `shell.workspaces`, `shell.myTasks` (AR and EN).
- [ ] **Step 6: Run the checks.** Run `npm run typecheck && npm test`. Expected: PASS, with the existing suites unchanged.
- [ ] **Step 7: Check it manually.** With `npm run dev`:
  - `/c/vibes` in AR and EN: the sidebar is on the start side, every existing nav item is present, and the switcher, quick-create, language, theme and sign-out all work.
  - At 375px: no horizontal scroll, and the drawer opens and closes.
  - `/control-tower`, `/tasks` and `/attendance` all render inside the shell.
- [ ] **Step 8: Commit.** `git commit -m "feat(ui): glass app shell with sidebar replaces the top bar"` with the files above.

### Task 4: Dashboards (KPI tiles, bar panels, activity feed)

**Files:**
- Create: `src/components/dash.tsx`
- Modify: `src/server/services/dashboard.ts`, `src/app/(app)/c/[company]/page.tsx`, `src/components/tower-overview.tsx`, `src/app/(app)/control-tower/page.tsx`, `src/app/(app)/c/[company]/layout.tsx` (pass `feed` only on the dashboard route; see Step 5), `src/lib/i18n.ts`
- Test: `tests/dashboard-feed.test.ts`

**Interfaces:**
- Consumes: `filterHref` from Task 2, `AppShell.feed` from Task 3, and `.kpi-tile`/`.bar-row`/`.bar-fill` from Task 1.
- Produces:
  - `KpiTile({ label, value, hint?, href?, tint }: { …; tint: string })`. It renders a `Link` when `href` is set.
  - `BarPanel({ title, rows, empty }: { title: string; rows: { key: string; label: string; value: number; display: string; href?: string }[]; empty: string })`.
  - `ActivityFeed({ upcoming, audit }: Awaited<ReturnType<typeof companyFeed>>)`.
  - `companyFeed(ctx: CompanyCtx): Promise<{ upcoming: { id: string; subject: string; dueAt: string | null }[]; audit: { id: string; action: string; entity: string; actorName: string | null; createdAt: string }[] | null }>`.
    - `upcoming`: the actor's own open activities ordered by `dueAt`, at most 8.
    - `audit`: the first 8 rows of `companyAudit(ctx, { page: 1 })` for `FOUNDER_ADMIN`/`COMPANY_ADMIN`, otherwise `null`.

- [ ] **Step 1: Write the failing tests** in `tests/dashboard-feed.test.ts`:
  - `companyFeed(await ctx(u("sales","vibes"),"vibes"))` returns `audit === null` and an `upcoming` array of length ≤ 8.
  - `companyFeed(await ctx(u("admin","vibes"),"vibes"))` returns a non-null `audit`, and none of its rows belong to another company. Check the rows' ids against `db.auditLog` `companyId`.
  - For an admin without contract permission, no audit row has `entity === "contracts"`.
- [ ] **Step 2: Run the tests and check that they fail.** Run `npx vitest run tests/dashboard-feed.test.ts`. Expected: FAIL, because `companyFeed` is not exported.
- [ ] **Step 3: Implement `companyFeed`** in `dashboard.ts`, reusing `companyAudit` (no new permission logic).
- [ ] **Step 4: Run the tests.** Same command. Expected: PASS.
- [ ] **Step 5: Build `dash.tsx` and rebuild the company dashboard.**
  - Four `KpiTile`s:
    - pipeline: `tint` set to the company colour, `href` to `/pipeline?view=table`;
    - won: tint `#b9f0e6`, `href` set to `filterHref(pipeline?view=table … "status","WON")`;
    - contacts: tint `#c9dcff`, `href` to `/contacts`;
    - tasks: tint `#ffe2b8`, `href` to `/tasks?bucket=overdue` when `overdue > 0`, otherwise `/tasks`.
  - Specific metrics become a second row of tiles with tint `#e5e1ff`.
  - `byStage` becomes a `BarPanel`, where each row links to `filterHref(base+"/pipeline?view=table","stageId",…)`. If the dashboard does not return stage ids, link to the pipeline board without a filter.
  - `leadsByStatus` becomes a second `BarPanel` linking to `filterHref(base+"/leads","status",k)`.
  - Keep the PR line and `TasksBoard`.
  - The feed: the company layout computes `companyFeed(ctx)` and passes `<ActivityFeed …/>` as `feed`. `AppShell` shows the feed column only when `usePathname() === "/c/<slug>"`.
- [ ] **Step 6: Restyle `TowerOverview`.** Its stat cards become `KpiTile`s, one per company with the tint set to the company colour, linking to `/c/<slug>`. Its per-company breakdowns become `BarPanel`s.
- [ ] **Step 7: Run the checks.** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 8: Check it manually.** Open `/c/plan-b` as admin and as `sales.plan-b`. The sales user sees no audit section. Clicking the leads "NEW" bar opens leads with the NEW filter pre-selected. At 1280px and up the feed column shows, and below that it is hidden.
- [ ] **Step 9: Commit.** `git commit -m "feat(dash): KPI tiles, bar panels and activity feed"`

### Task 5: Lists, tables, kanban, forms and dialogs

**Files:**
- Modify: `src/components/resource-table.tsx`, `src/components/tasks-board.tsx`, `src/components/kanban.tsx`, `src/components/record-drawer.tsx`, `src/components/record-form.tsx`, `src/components/ui.tsx`

**Interfaces:**
- Consumes: the `.filter-box`, `.ledger`, `.status-chip`, `.panel` and `.btn*` classes from Task 1.

- [ ] **Step 1: Restyle `ResourceTable`.** Wrap the search, filter select and quick chips in `<div className="filter-box flex flex-wrap gap-2">`. Give the table `className="table-base ledger"`. Set `aria-selected` on the row whose drawer is open.
- [ ] **Step 2: Change `StatusBadge`** in `ui.tsx` to render `.status-chip`, with `--c` mapped from today's tone colours.
- [ ] **Step 3: Restyle `Modal` and the record drawer.** Their surfaces become `glass rounded-tile`. The drawer keeps its slide animation, which is covered by the reduced-motion block.
- [ ] **Step 4: Restyle kanban.** Columns become `panel`, and cards become `glass rounded-box` with a hover lift.
- [ ] **Step 5: Run the checks.** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 6: Check it manually.** Open leads, contacts, pipeline (board and table), tasks and contracts in both themes. Every action and filter that worked before still works.
- [ ] **Step 7: Commit.** `git commit -m "feat(ui): glass filter box, ledger tables, status chips, kanban and dialogs"`

### Task 6: Animated auth stage (login, signup, reset password, launcher)

**Files:**
- Create: `src/components/auth-stage.tsx`
- Modify: `src/app/login/page.tsx`, `src/app/signup/page.tsx`, `src/app/reset-password/page.tsx`, `src/app/page.tsx`, `src/components/auth-forms.tsx`, `src/app/globals.css`, `src/lib/i18n.ts`

**Interfaces:**
- Produces: `AuthStage({ children, color? }: { children: React.ReactNode; color?: string })`. It is a server component, purely presentational, `aria-hidden` on the decoration, and has no JS. Its root is `.auth-stage`.

- [ ] **Step 1: Add the CSS** to `globals.css` under `.auth-stage`:
  - three blurred aurora blobs: `46vmax #0e9f8f` top-end, `40vmax #2563eb` bottom-start, and `24vmax #9aa6b8` at opacity .25;
  - an 18s/22s `alternate` drift;
  - 12 twinkling 4px dots;
  - one 3D cube (6 faces, `1.5px solid #7fe3d6aa`, gradient `#0e9f8f33→#2563eb22`), slowly rotating;
  - a dashed ring `#ffffff2e`;
  - an orb tile, 44px, radius 13px.

  The card is `glass rounded-tile w-[min(420px,100%)]` with `cardIn` (from `translateY(30px) scale(.96)`, opacity 0). Below 640px, hide the cube and dots after the 8th, as the reference does. Under reduced motion there is no animation at all.
- [ ] **Step 2: Build `AuthStage`.** It renders the decoration plus a centred stage, with an optional company `color` used on the orb glow.
- [ ] **Step 3: Rework the login, signup and reset pages.** Drop `TopBar`, wrap the form in `AuthStage`, and add a small `PrefControls` in the corner.
- [ ] **Step 4: Rework `LoginForm`.**
  - At the top: the wordmark in the company colour, then the heading (`login.title`), then the company name.
  - Inputs and button use the new classes.
  - Add the "keep me signed in" checkbox only if the auth API already supports a remember flag. If it doesn't, leave it out, because this plan adds no new auth behaviour.
- [ ] **Step 5: Rework the launcher** (`src/app/page.tsx`). Signed out, it renders on `AuthStage`, with the six company cards as `glass rounded-tile` with a hover lift. Signed in, it renders inside `PersonalShell`, with each company as a `KpiTile` (tint set to the company colour) showing the live figures it shows today. The database-down notice keeps working.
- [ ] **Step 6: Run the checks.** Run `npm run typecheck && npm test && npm run build`. Expected: PASS.
- [ ] **Step 7: Check it manually.** Check `/`, `/login?company=plan-b`, `/signup` and `/reset-password` in AR and EN, dark and light, and at 375px. Turn on the OS reduced-motion setting: the stage is static. Signing in still works with the seeded admin from `.env`.
- [ ] **Step 8: Commit.** `git commit -m "feat(auth): animated Plan B sign-in stage and launcher"`

### Task 7: Static GitHub Pages preview and final verification

**Files:**
- Modify: `src/demo/views.tsx` (`DemoAppFrame`, `DemoLauncher`), the `*.static.tsx` layouts that render nav (`src/app/(app)/c/[company]/layout.static.tsx`, `src/app/(app)/control-tower/layout.static.tsx`)

**Interfaces:**
- Consumes: `AppShell` and `NavItem` (Task 3), `AuthStage` (Task 6), `KpiTile` (Task 4).

- [ ] **Step 1: Update the demo shell.** `DemoAppFrame` and the static company and tower layouts render `AppShell` with the demo user and the same nav items as their server counterparts. `DemoLauncher` uses `AuthStage`/`KpiTile` the way Task 6 does.
- [ ] **Step 2: Build the preview.** Run `npm run build:pages`. Expected: exit 0, with `out/` containing `index.html`.
- [ ] **Step 3: Run the full suite.** Run `npm run typecheck && npm test && npm run build`. Expected: all PASS.
- [ ] **Step 4: Do a final visual pass.** Screenshot `/`, `/login?company=plan-b`, `/c/plan-b`, `/c/plan-b/leads`, `/c/plan-b/pipeline` and `/control-tower` in AR dark, EN light, and AR at 375px. Compare them against hr.plan-b-eg.space for palette, radii, glass, tiles and bars.
- [ ] **Step 5: Commit.** `git commit -m "feat(preview): static preview uses the Plan B shell"`
