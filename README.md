# Control Tower CRM — Multi-Company CRM, Contracts, PR & Operations Platform

One platform for the group's six companies, with strict server-side RBAC and tenant isolation:

| Company | Arabic | Profile | Company-specific modules |
|---|---|---|---|
| **Plan B** | بلان بي | Founded 2017 · B2B · `LARGE_DB` | Corporate accounts, cohorts, invoices, B2B deal pipeline |
| **Lead Organization** | ليد أورجانيزيشن | B2C | Affiliates with referral tree, conversions, auto-generated multi-level commissions |
| **Pixel Studio** | بيكسل ستوديو | B2B + B2C | Corporate **and** individual client accounts, creative briefs, deliverables, revisions, billing milestones |
| **Lead Events** | ليد إيفنتس | B2B + B2C | Events, sponsors, vendors, attendees + check-in, pre/day/post-event checklists, follow-ups |
| **HIS Habib Institution Solutions** | إتش آي إس — حبيب لحلول المؤسسات | B2B + B2C · `PRE_LAUNCH` | Consulting academy & courses on integrated identity / integrated administrative identity (الهوية المتكاملة / الهوية الإدارية المتكاملة): institutional consulting and course pipelines, course runs, accounts, invoices |
| **Vibes** | فايبز | B2B | Client accounts, campaigns with ROI, KPI targets vs actuals, monthly retainers, invoices |

`/` is a **public company launcher**: *"Which company workspace do you want to enter?"*. It shows the six companies as separate windows with their public profile (name, segment, founded year, pre-launch status) and no tenant data. Clicking a card opens that company's sign-in (`/login?company=<slug>`) with the company preselected, and after sign-in you land in its workspace. Once signed in, the launcher shows live figures for your workspaces and locks the rest. A Founder or super admin can switch between all six companies without signing in again, and also gets a switch to the **Founder Control Tower**.

Every company also gets: shared **contacts** (cross-company graph), **pipelines/deals** (Kanban + table), **leads** (with convert-to-deal), **tasks / notes / follow-ups / visits / check-ins**, the full **PR module** (campaigns with approval, media contacts, pitches with approval, coverage tracking, press kits & links), **contracts**, **Excel/CSV import & export**, and an **audit log**.

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS · Prisma 6 · PostgreSQL 17 · Zod · SheetJS (`xlsx`) · bcrypt · Vitest

## Setup

Requirements: Node.js 20+ and either Docker **or** nothing else (an embedded PostgreSQL option is included).

```bash
npm install
cp .env.example .env            # Windows: copy .env.example .env

# 1) Start PostgreSQL — pick one:
npm run db:up                   # Docker: postgres:17 on :5432 (creates control_platform + control_platform_test)
npm run db:embedded             # No Docker: real PostgreSQL 17 from npm binaries; leave this terminal open

# 2) Create the schema and load demo data
npx prisma migrate dev --name init    # or: npm run db:push
npm run db:seed                 # idempotent — safe to run any number of times
# optional: a large Plan B dataset to exercise LARGE_DB mode
SEED_PLAN_B_ROWS=50000 npm run db:seed

# 3) Run
npm run dev                     # http://localhost:3000
```

Production: `npm run build && npm run db:deploy && npm start` (serve behind HTTPS; cookies are `Secure` in production).

The schema enables the `pg_trgm` extension, which backs trigram indexes for search on large tenants. The database role running migrations must be allowed to `CREATE EXTENSION` (the Docker and embedded databases are). **Upgrading an existing database:** run `npx prisma migrate dev --name company-metadata` (or `npm run db:push`), then `npm run db:seed`. The seed applies the new company metadata once, controlled by `Company.profileRevision`, and moves HIS's old `segment` custom field into the built-in lead `segment` column. Later Founder edits are never overwritten.

### Seeded accounts

All seeded accounts use the password in `SEED_PASSWORD` (default `ControlTower#2026`). **Change it before sharing a seeded environment.**

| Who | Login |
|---|---|
| Demo founder — `FOUNDER_ADMIN` (only when `SEED_DEMO_FOUNDER` is not `"false"`; the test suite always seeds it) | `dr@group.example` |
| Per company, per role | `<role>.<company-slug>@group.example` — roles `admin`, `leader`, `sales`, `organizer`, `viewer`; slugs `plan-b`, `lead-organization`, `pixel-studio`, `lead-events`, `his`, `vibes` (e.g. `sales.vibes@group.example`) |
| Multi-company user | `sara.multi@group.example` — Vibes admin, Pixel Studio sales, Plan B viewer |
| Suspended account (cannot log in) | `suspended.user@group.example` |
| Member with paused operations | `paused.sales@group.example` (Lead Events) |

`admin.plan-b@group.example` has been granted read access to Plan B contracts, to demonstrate the per-membership contract permission.

**Super admin from the environment.** Set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` and optionally `SEED_ADMIN_NAME` in your local `.env` (or your host's secret settings), then run `npm run db:seed`. This creates a `FOUNDER_ADMIN` account with access to every company. The password is only read by the seed and stored as a bcrypt hash; it is never committed or sent to the browser. The account is created once, so changing the variables later does not modify an existing account; use **Change password** in the app instead.

**Co-founder (second founder-level account).** Set `SEED_COFOUNDER_EMAIL`, `SEED_COFOUNDER_PASSWORD`, `SEED_COFOUNDER_NAME` and `SEED_COFOUNDER_NAME_AR` in `.env` (see `.env.example`) and run `npm run db:seed`. The account gets the same `FOUNDER_ADMIN` role: every company, the Founder Control Tower, and contracts. Its creation is written to `audit_logs` as a system action `seed_founder`. Like the super admin, it is created once and its password exists only as a bcrypt hash in the database.
- **Rotate a short initial password before production.** The seed warns when the password is under the app's 10-character policy.
- Set `SEED_COFOUNDER_ROTATE="true"` to require a new password at first sign-in. This is always applied on a production host (`NODE_ENV=production` or Vercel) when the password is weak.
- Check the email carefully. A domain typo such as `gmil.com` (for `gmail.com`) still works for sign-in, because sign-in doesn't verify the address, but that address can never receive mail. The sign-in form and the admin lists flag likely typos.
- The seed accepts any password here, but the app's own policy for sign-ups and resets is at least 10 characters with upper- and lower-case letters and a digit. Use a strong password for any shared or deployed environment.

### Tasks

- **Workspace tasks** (`/c/<company>/tasks`): tabs for Overdue, Today, Upcoming and Completed, each with a count. "Today" follows the viewer's own time zone.
  - Filter by assignee (everyone, me, unassigned, a teammate), by priority, or with search.
  - Tick a task to complete or reopen it, change the due date in place, or quick-add a task due today.
  - Each task shows links to its lead, deal, contact, contract and event.
- **My tasks** (`/tasks`): your tasks across every company you can open. The bell in the top bar shows how many are overdue or due today.
- **Priority:** `LOW`, `MEDIUM` (the default), `HIGH` or `URGENT`.
- **Contract links:** only people who can read contracts in that company can link a task to a contract. Everyone else sees the link as 🔒, never the contract's title.
- These came in the additive migration `task_priority_contract_link`: two nullable columns plus indexes.

### Attendance (fingerprint clock-in / clock-out)

Attendance is **one global system for all six companies**. Each person has one set of enrolled fingerprints and one attendance record; the company is an optional tag on a shift.
- **Where:** `/attendance` (My attendance, from the bell menu) and the **Attendance / البصمة والحضور** page in every workspace (`/c/<company>/attendance`). Both show the same shift and history.
- **Enroll Fingerprint:** registers a WebAuthn platform credential (fingerprint, Face ID or Windows Hello) with `@simplewebauthn`, once per device for all companies. Only the public key is stored, in `attendance_credentials`.
- **Clock in / out with the fingerprint:** checks a fresh WebAuthn assertion (user verification required, signature counter updated), then records the shift in `attendance_logs` with method `PASSKEY_BIOMETRIC`.
- **Fallback for devices without a sensor:** clock in from the signed-in device. The log is tagged `DEVICE_PIN` and stores a device-fingerprint hash, IP, user agent and, optionally, location.
- **Company tag:** "Working from" picks the company a clock-in is tagged with (`attendance_logs.company_id`, nullable). It defaults to the workspace the page was opened from; "No specific company" leaves it empty.
- **Rules:**
  - **One open shift per person across all companies.** A second clock-in, from any workspace, is refused until the person clocks out. This is serialised with a per-user transaction-scoped advisory lock, which also works through Supabase's transaction pooler.
  - Clock-out stores `duration_minutes` and closes the shift wherever it was started.
  - The tagged company's rules apply: a clock-in after `work_start_time` + `grace_minutes` (business time zone) is `LATE`; `require_biometric` refuses the fallback; `allowed_geo_radius_m` with an office location requires a position inside the radius. Clock-out uses the rules of the shift being closed. An untagged shift has no lateness rule.
  - A founder pause on a company blocks clock-ins tagged with it; clocking out is always allowed.
- **Who sees what:**
  - Everyone sees their own shift timer and last 30 days, with the company of each shift.
  - Company admins get the daily board of their members (wherever each shift is tagged, shown in a "Working at" column), CSV export (`/api/c/<company>/attendance/export?from=&to=`, with a `company` column) and the company's rules form.
  - Founders get the **Attendance monitor** in the Control Tower: each person once with where they work, group totals, a per-company breakdown (members present, working there now, shifts tagged there), and controls to adjust a shift or add a manual entry (optionally tagged, marked `MANUAL_OVERRIDE`).
- **Audit:** `audit_logs` records `attendance_enroll`, `attendance_unenroll`, `clock_in`, `clock_out`, `attendance_rules`, `attendance_override`, `attendance_manual_entry` and CSV `export`, with the shift's company when it has one.
- **Fingerprints are tied to the site address.** WebAuthn needs HTTPS or `localhost`. A fingerprint enrolled on `localhost` or one preview URL must be enrolled again on the production domain.

### Lists and record drawer

- **Quick filters:** lists of leads, contacts, accounts, deals and other modules have chips for "My records" and each status.
- **Saved views:** a view saves the current filters and search in this browser.
- **Density:** switch between comfortable and compact rows.
- **Record drawer:** click a record's first column to open a side panel. It shows required fields, linked records, other details, and the record's tasks with quick-add.
- **Deep links:** `?open=<id>` opens a record's drawer and `?new=1` opens the create form. The top bar's "+" quick-create menu uses these links.

### Language and theme

The top bar on every screen has **AR / EN** and **Dark / Light** switches. Each is one button: a single click flips to the other option.
- **Language:** switches the interface language and sets `lang` and `dir` (`rtl` for Arabic) on `<html>`. Brand names and data people entered are shown as they are.
- **Theme:** colors come from CSS variables in `tailwind.config.ts`. Dark mode uses graphite surfaces (`#131314` / `#1e1f20` / `#282a2c`), neutral grey text and borders, and a soft blue accent. The light theme mirrors each color scale so contrast holds in both modes. Transitions are paused during a switch, so every surface changes in the same frame.
- **Persistence:** both choices are saved in cookies (`cp_lang`, `cp_theme`) and `localStorage`. The server renders the right theme and language on first load, so nothing flashes. If the cookies are cleared, `localStorage` restores them.
- **Adding text:** put new strings in `src/lib/i18n.ts`. The Arabic dictionary must have every English key, which the type checker enforces.

### Accounts, allowlist and sign-up

- **Users & access** (each workspace's sidebar, for Company Admins and the Founder):
  - Allow an email with a role, an optional note and an optional expiry. An existing account gets the membership immediately; a new email becomes a pending invite.
  - Enable or disable members, change roles, set or generate passwords (the member must change it at next sign-in, and their sessions end), revoke access or pending invites.
- **Self-service sign-up** (`/signup?company=<slug>`) only works for emails with a pending, unexpired invite. It creates the account with the approved role or roles and signs the person in. Any other email is refused.
- **Guardrails:** Company Admins cannot change their own access or another Company Admin's, cannot promote anyone to Company Admin, and cannot pause operations. They can only reset passwords for accounts that belong to their company alone, so they can never take over an account that also opens another company. The Founder can do all of this.
- **Control Tower → Access list (all)** shows every invite across the six companies.
- **Audit:** invites, grants, revocations, role and status changes, password resets, sign-ups, sign-ups refused, logins, failed logins and logouts are all written to `audit_logs` (logins also stay in the access log).

## Free preview deployment (Vercel Hobby + Neon or Supabase)

The app is a standard Next.js 15 server app with Prisma on PostgreSQL. It needs no local files or background workers. Login throttling, sessions and audit logs live in the database, so it runs on serverless hosts as-is.

1. **Database.** Create a free Postgres database:
   - Neon: copy both the *pooled* and the *direct* connection strings.
   - Supabase (Project → Connect): copy the **Transaction pooler** string (port 6543, for the app) and the **Session pooler** string (port 5432, for migrations and the seed). The *Direct connection* host `db.<project-ref>.supabase.co` is IPv6-only, so from most home networks use the Session pooler instead.
   - Append `sslmode=require` to both Supabase strings.
   - The schema uses the `pg_trgm` extension; both providers support it, and the first migration enables it.
2. **Schema and data.** Run these once from your machine against the **direct** URL:
   ```bash
   DATABASE_URL="<direct url>" npx prisma migrate deploy
   DATABASE_URL="<direct url>" SEED_PASSWORD="<strong value>" SEED_ADMIN_EMAIL=… SEED_ADMIN_PASSWORD=… npm run db:seed
   ```
   - The seed also loads the demo staff and records.
   - Use a strong `SEED_PASSWORD`: demo accounts such as `admin.plan-b@group.example` use it.
3. **Vercel project.** Import the GitHub repo. The framework preset is Next.js and the build command is `npm run build` (it runs `prisma generate`). Set these environment variables:
   - `DATABASE_URL`: the **pooled** URL.
     - Supabase: the transaction pooler with `?pgbouncer=true&connection_limit=1&sslmode=require` appended. `pgbouncer=true` turns off prepared statements, which the transaction pooler cannot hold.
     - Neon: the `-pooler` host with `sslmode=require`.
   - The schema deliberately has no `directUrl`: migrations and the seed are pointed at the direct/session URL by overriding `DATABASE_URL` on the command line (step 2). This keeps `npm test`, which migrates the test database the same way, from ever reaching another database.
   - `NEXT_PUBLIC_APP_TIME_ZONE` (optional, default `Africa/Cairo`): Vercel servers run on UTC, so timestamps are always printed in this zone.
   - `INSECURE_COOKIES`: leave unset. Vercel serves HTTPS, so session cookies stay `Secure`.
   - No seed variables are needed on Vercel; seeding happens from your machine in step 2.
4. **Later schema changes.** Run `prisma migrate deploy` against the direct URL before or after each deploy that adds a migration.
5. **Preview link.** Every push gives a `*.vercel.app` URL.
   - Vercel Deployment Protection, on by default for previews, limits who can open it.
   - The app's own sign-in, allowlist and invites still apply.
   - Before sharing, rotate seeded passwords, or delete demo users you don't need.

Checks before the first deploy:
- `npm run typecheck` and `npm run build` pass locally.
- `prisma migrate status` against the target database shows no pending migrations.

## Verification

```bash
npm run typecheck   # TypeScript, no emit
npm test            # resets and seeds the TEST database, runs integration tests against PostgreSQL
npm run build       # production build
```

`npm test` uses `TEST_DATABASE_URL` and refuses to run if that URL does not contain `test`. The suite covers:

- **Tenant isolation** — non-members get 404 for other companies; lists, reads, updates and deletes never cross `company_id`; foreign keys (deals, stages, contacts, owners) pointing into another company are rejected; module availability per company; cross-company contact graph hides other companies' amounts; company audit logs are scoped.
- **RBAC** — the permission matrix, VIEWER read-only, SALES ownership limits, ORGANIZER scope, founder-only contracts with explicit read grants, admin-only PR approval.
- **Founder controls** — company pause (HTTP 423 for everyone but the founder), per-member pause, record freeze/unfreeze, suspension enforced on every request with session revocation, forced password reset.
- **Auth** — bcrypt hashes, hashed session tokens, rate limiting, token rotation.
- **Business rules** — multi-level referral commissions, cycle-free referral trees, won/lost stages, lead conversion, revision counting, custom-field validation, soft delete/restore with audit diffs.
- **Import/export** — Arabic CSV header detection, real `.xlsx` with dates, name→id reference resolution inside the tenant, row-level error reports, all-or-nothing vs valid-only commits, rollback on database errors, role-gated export.
- **Seed idempotency** — the seed runs twice during setup.

## Architecture

```
prisma/schema.prisma          data model: every tenant table carries companyId
prisma/seed-data.ts           idempotent seed (deterministic ids + upsert)
src/lib/                      client-safe: companies, RBAC matrix, resource definitions, formatting
src/server/
  auth/                       bcrypt passwords, DB sessions (hashed tokens, rotation), login rate limiting
  context.ts                  Actor + CompanyCtx: membership check, suspension, pause, ownership guards
  http.ts                     API wrapper (session → actor, rotation, same-origin check, error mapping)
  audit.ts                    JSON before/after snapshots and field-level diffs
  services/resource.ts        generic CRUD engine driven by src/lib/resources.ts
  services/hooks.ts           business rules (commissions, stage status, approvals, revisions…)
  services/*.ts               contacts graph, pipelines, contracts, founder tower, import/export, dashboards
src/app/api/…                 REST endpoints (all under /api/c/[company]/… are tenant-scoped)
src/app/(app)/…               hub, company workspaces, Founder Control Tower
tests/                        integration tests against PostgreSQL
```

### Security model

- **Every request** resolves the session server-side (`resolveSession`) and rejects revoked, expired, suspended or deleted accounts. The edge middleware only checks that a cookie exists.
- Session cookies are `HttpOnly`, `SameSite=Lax`, `Secure` in production; only a SHA-256 of the token is stored. Tokens rotate every 15 minutes (via the presence heartbeat), have a 12-hour idle timeout and a 7-day absolute lifetime. Password resets and suspensions revoke all sessions.
- Logins are throttled per email (5 failures / 15 min) and per IP (25 / 15 min), stored in the database so limits hold across instances.
- Every tenant query includes `companyId` from the resolved context — never from the request body. Referenced ids are verified to belong to the same company. Unknown and forbidden companies both return 404.
- State-changing API calls from another origin are rejected.
- Contracts are visible only to the founder and to memberships with `canViewContracts`; only the founder can create, edit, renew, terminate, import or export them.
- Deletes are soft by default (`deletedAt`); admins can restore, and only the founder can hard-delete.

### Roles

| Role | Scope |
|---|---|
| `FOUNDER_ADMIN` | Everything in all six companies; Control Tower; users, roles, suspension, password resets; pause companies / members; freeze records; contracts; full audit and access logs |
| `COMPANY_ADMIN` | Their company: CRM, pipelines and custom fields, PR approvals, deletes and restores, import/export, company audit log |
| `LEADER` | Supervises CRM, operations and PR; import/export; no deletes on CRM |
| `SALES` | Leads, deals, contacts, follow-ups — edits limited to records they own, created or are assigned |
| `ORGANIZER` | Operational modules (cohorts, events, checklists, briefs…), tasks, visits, PR execution — ownership-limited edits |
| `VIEWER` | Read-only: visits, check-ins and status reviews; no finance, no contracts |

A user can hold a different role in each company (`user_company_memberships`). Each membership can be suspended or have its operations paused independently.

### Company metadata and target segments

- Each company has a `foundedYear`, a `targetSegment` (`B2B`, `B2C`, `B2B_AND_B2C`), a `lifecycleStatus` (`ACTIVE`, `PRE_LAUNCH`), a `scaleTier` (`STANDARD`, `LARGE_DB`), and a full legal name, launch date and scope in English and Arabic. Only the Founder edits them, in **Control Tower → Company profiles**; every change is audited with a diff.
- Leads have a `segment` (B2B/B2C) and accounts have a `clientType` (corporate/individual), both validated against the company's target segment. Plan B (B2B) rejects B2C leads and gives new leads B2B by default. Vibes rejects individual accounts. Pixel Studio, Lead Events and HIS accept both.
- **`LARGE_DB` tenants (Plan B):** list APIs use keyset (cursor) pagination with an `id` tie-breaker, so deep pages stay fast and never skip or repeat rows. Tables scroll infinitely with virtualized rows. Search and filters are indexed: `(companyId, deletedAt, createdAt)` composites plus trigram GIN indexes on names and titles. Exports stream through the same cursor (up to 100,000 rows). Query parameters: `cursor`, `count=0` (skip the total), and `from` / `to` (created date).

## Importing Dr.'s sheets

Workspace → **Import / Export**: choose the entity, upload `.xlsx`/`.csv` (≤ 10 MB, ≤ 5,000 rows), review the auto-detected mapping (English and Arabic headers, plus custom fields), validate, then commit. Reference columns can hold human values: account and campaign names, affiliate codes, contact emails or names, pipeline and stage names, user emails. They are resolved only inside the current company. Choose **valid rows only** or **all-or-nothing**; either way the write is a single PostgreSQL transaction, and a database error rolls back everything. Contacts that already exist (same email or phone) are linked rather than duplicated. A downloadable error report lists the problems on each row.

**Per-company workbooks.** A workbook can hold one sheet per company. Inside a workspace, the importer opens the sheet named for that company automatically (it matches the slug, name, Arabic name or full name, e.g. `Plan B`, `بلان بي`, `HIS courses`). Picking a sheet named for another company is refused. If you map a **Workspace** column (`workspace`, `مساحة العمل`, `الكيان`…), rows that name another company are rejected with a clear error instead of being imported into the wrong tenant. Segment cells accept `B2B`, `B2C`, `Corporate`, `Individual`, `شركات` and `أفراد`.

**Company profiles (Founder).** Control Tower → Company profiles imports and exports one row per company. Recognised columns include `founded_year` / `سنة التأسيس`, `target_segment` / `الشريحة المستهدفة` and `status` / `الحالة`. Accepted values:
- Target segment: `B2B`, `B2C`, `B2B & B2C`, `both`, `كلاهما`.
- Status: `Active`, `Pre-launch`, `Upcoming`, `قريباً`.
- Founded year: `2017`, `"2017.0"`, `٢٠١٧`, or a date cell.

Blank cells keep the current value. Unknown companies, invalid years and duplicate rows are reported per row. The export re-imports with no changes.
