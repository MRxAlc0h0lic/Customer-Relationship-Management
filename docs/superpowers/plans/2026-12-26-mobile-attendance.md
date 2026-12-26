# Mobile Attendance App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Employees clock in and out from an Android/iOS app with their fingerprint, and the server accepts it only inside the office geofence (initially the owner's laptop location).

**Architecture:**
- Server side:
  - The geofence check gets stricter: it adds accuracy and mock-location checks, and untagged shifts must be inside some fence.
  - A new "app device key" credential type: a P-256 key that the app keeps behind the phone's biometric unlock. The server verifies its signatures with `node:crypto`.
  - Bearer-token sessions for the app, and `/api/mobile/*` routes.
- App side: an Expo (React Native) app in `mobile/` that talks to those routes. An Android APK is built locally.

**Tech Stack:**
- Next.js 15 route handlers, Prisma 6 and Vitest (real test DB).
- Expo SDK 58: expo-secure-store, expo-local-authentication, expo-location, expo-crypto and expo-build-properties.
- `@noble/curves` (P-256) in the app.

**Spec:** `docs/superpowers/specs/2026-12-26-mobile-attendance-design.md`

## Global Constraints

- The server decides the geofence. App-side checks are display only.
- The office for all six companies is lat 29.9676043, lng 31.2504469, with a radius of 150 m, editable in the company attendance rules.
- Refuse in these cases:
  - a location reported as mocked;
  - a location whose accuracy (m) is greater than the fence radius;
  - an untagged clock action that is outside every fence, whenever any company has a fence.
- Every clock-in and clock-out from the app requires the biometric unlock of the device key.
- Signed message: `${challenge}|${action}|${lat}|${lng}|${accuracy}|${mocked ? 1 : 0}`, where each number is `String(n)` exactly as sent in JSON.
- Shifts recorded from the app use method `PASSKEY_BIOMETRIC`, `credentialRef` = the credential row id, and transports `["app"]` on the credential.
- The test build talks to `http://192.168.1.54:3000` (cleartext allowed in that build only). The server address is editable on the app's sign-in screen.
- Never run destructive Prisma commands on `control_platform`. Tests run with `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="موافق"`.
- Cookie sessions for the web stay exactly as they are.

## Review Focus

1. A replayed clock request (same challenge and signature sent twice) must fail the second time.
2. A signature made by another user's device key, or a signature over different coordinates than those sent, must be refused.
3. An untagged web clock-in with no location, while fences exist, must be refused, closing the old loophole. With no fences configured, behaviour is unchanged.
4. A revoked or expired bearer token gets 401. A request with both a cookie and a bearer token uses the cookie, and web sessions still rotate.
5. A WebAuthn passkey flow must never accept an app credential, and the reverse.

---

### Task 1: Stricter geofence (accuracy, mock, untagged loophole)

**Files:**
- Modify: `src/server/services/attendance.ts` (`clockSchema.geo`, `enforceRules`, `clock`)
- Modify: `src/components/attendance-panel.tsx` (`position()` also returns `accuracy`; always send geo when available)
- Test: `tests/attendance-geofence.test.ts`

**Interfaces:**
- Produces:
  - `export type Geo = { lat: number; lng: number; accuracy?: number; mocked?: boolean }`
  - `export async function assertGeofence(tag: Company | null, geo: Geo | null | undefined): Promise<void>`. It throws 400 when geo is required but missing, and 403 when the location is outside, mocked or too imprecise. With a tag, only the tag's fence applies. Untagged with ≥1 fenced company, geo must be inside at least one fence. Untagged with no fences, no check.
  - `clock()` calls `assertGeofence` in place of the fence half of `enforceRules`.

- [ ] **Step 1: Write the failing tests.** `tests/attendance-geofence.test.ts` sets a fence (lat 29.9676043, lng 31.2504469, 150 m) on company `vibes` in `beforeAll` and clears it in `afterAll` (all other companies get null). Use the sales user of `vibes`, and clock out after each successful clock-in. Use `clock(actor, {action:"in", method:"DEVICE_PIN", deviceId:"test-device-123", geo, company:null}, meta, null)` and also with `company:"vibes"`. Cases:
  - `untagged clock-in without geo while a fence exists → 400`
  - `untagged clock-in 1 km away → 403`
  - `untagged clock-in inside the fence → ok, then clock-out inside → ok`
  - `mocked location inside the fence → 403`
  - `accuracy 400 m inside the fence → 403`
  - `with no fences anywhere, an untagged clock-in without geo still works` (clear the fence inside this test, restore after)
- [ ] **Step 2:** Run `npx vitest run tests/attendance-geofence.test.ts`. Expected: the 400/403 cases FAIL (they succeed today).
- [ ] **Step 3:** Implement `assertGeofence` and the schema change. Geo schema: add `accuracy: z.number().min(0).max(100000).optional()` and `mocked: z.boolean().optional()`. Keep the `DEVICE_PIN`/`requireBiometric` half of `enforceRules`. Web panel: `position()` resolves `{lat,lng,accuracy}`, and clock-in/out always tries to send it.
- [ ] **Step 4:** Run the test file, then `npm test`. Expected: the new file passes. Full suite: only the 2 baseline `tasks.test.ts` failures.
- [ ] **Step 5:** Commit `feat(attendance): geofence checks accuracy, mock locations and untagged shifts`.

### Task 2: App device key — enrol, challenge, signed clock

**Files:**
- Create: `src/lib/attendance-message.ts` (pure; also imported by the app)
- Create: `src/server/services/attendance-app.ts`
- Modify: `src/server/services/attendance.ts`:
  - export an internal `recordClock(actor, data, meta, current, credentialRef)`; `clock()` becomes verify, then `recordClock`;
  - `takeChallenge` and `storeChallenge` accept purpose `"app"`;
  - WebAuthn option and verify paths ignore credentials whose transports include `"app"`.
- Test: `tests/attendance-app.test.ts`
- Add dev dependency: `@noble/curves@2.5.2`

**Interfaces:**
- Consumes: `assertGeofence` and `Geo` (Task 1).
- Produces:
  - `export function clockMessage(m: { challenge: string; action: "in" | "out"; lat: number; lng: number; accuracy: number; mocked: boolean }): string` in `src/lib/attendance-message.ts`.
  - `export async function appEnrol(actor: Actor, input: unknown): Promise<{ id: string; deviceName: string }>`. Input: `{ credentialId: string(16..200), publicKey: base64url of a 65-byte uncompressed P-256 point, deviceName: string(1..80) }`. It is audited `attendance_enroll` with `{ transports:["app"] }`.
  - `export async function appChallenge(actor: Actor): Promise<{ challenge: string }>`. 32 random bytes in base64url, stored under purpose `"app"`, valid for 5 minutes, single use.
  - `export async function appClock(actor: Actor, input: unknown, meta: { userAgent: string | null }): Promise<{ log: LogView }>`. Input: `{ action, credentialId, signature: base64url 64-byte r||s, geo: { lat, lng, accuracy, mocked }, company?: string | null }`.
    - It verifies with `crypto.verify("sha256", msg, { key: <JWK from point>, dsaEncoding: "ieee-p1363" }, sig)`.
    - The credential must belong to the actor and carry `"app"`.
    - It then runs geofence plus `recordClock` with method `PASSKEY_BIOMETRIC` and updates `lastUsedAt`.

- [ ] **Step 1: Write the failing tests** in `tests/attendance-app.test.ts`. Use `p256` from `@noble/curves/nist.js` to make keys and `clockMessage` to sign, exactly as the app will. Fence on `vibes` as in Task 1; the clocks are untagged. Cases:
  - `enrols an app key and clocks in and out with a valid signature` (the log method is `PASSKEY_BIOMETRIC` and `credentialRef` = the enrolled id)
  - `a replayed signature is refused the second time` (400)
  - `a signature over different coordinates is refused` (403)
  - `another user's app key is refused` (403)
  - `an app credential is not offered or accepted by the WebAuthn path`: `authenticationOptions` for a user with only an app key → 400 "Enroll a fingerprint…"
  - `outside the fence → 403 even with a valid signature`
- [ ] **Step 2:** Run the file. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement as in Interfaces. Build the JWK from the point: `x = point[1..33]` and `y = point[33..65]` in base64url, with `kty:"EC"` and `crv:"P-256"`.
- [ ] **Step 4:** Run the file, then `npm test`. Expected: the file passes; the suite has only the baseline failures.
- [ ] **Step 5:** Commit `feat(attendance): app device key enrolment and signed clock-in/out`.

### Task 3: Bearer sessions and `/api/mobile/*` routes, and set the office location

**Files:**
- Modify: `src/server/http.ts` (`api()` reads the session from the cookie, else from `Authorization: Bearer <token>`; no rotation for bearer sessions)
- Modify: `src/middleware.ts` (let `/api/` requests that carry `Authorization: Bearer` through to the real check; make `/api/mobile/login` public)
- Create routes:
  - `src/app/api/mobile/login/route.ts`: POST `{email,password}` → `{ token, expiresAt, name }`. It reuses `login()`, so lockout and audit stay the same. No cookie is set.
  - `src/app/api/mobile/logout/route.ts`: POST; revokes the bearer token.
  - `src/app/api/mobile/me/route.ts`: GET → `{ name, open, history (last 14), enrolled: string[] (the actor's app credentialIds), fences: { name, lat, lng, radius }[] }`.
  - `src/app/api/mobile/enrol/route.ts`, `src/app/api/mobile/challenge/route.ts`, `src/app/api/mobile/clock/route.ts`: POSTs wrapping the Task 2 services, with `assertRate` 10/min on clock.
- Create: `scripts/set-office.ts` (`npx tsx scripts/set-office.ts <lat> <lng> <radiusM>`): sets `officeLat/officeLng/allowedGeoRadiusM` on every company and writes one audit row per company (`attendance_rules`, actor null).
- Test: `tests/mobile-api.test.ts` (calls the route handlers with `new NextRequest(...)`)

**Interfaces:**
- Consumes: `appEnrol`, `appChallenge`, `appClock` (Task 2) and `myAttendance`.
- Produces the HTTP contract the app uses (Task 4); the shapes are listed above. Errors come back as `{ error: string }` with the HTTP status.

- [ ] **Step 1: Write the failing tests:**
  - `mobile login returns a token and sets no cookie`
  - `GET /api/mobile/me with the bearer token → 200 with fences`
  - `after mobile logout the same token → 401`
  - `a bad bearer token → 401`
  - `a cookie request still works and is unaffected by a bearer header` (cookie wins)
- [ ] **Step 2:** Run it. Expected: FAIL (routes missing).
- [ ] **Step 3:** Implement the routes and the auth change.
- [ ] **Step 4:** Run the file, then `npm test`, then `npx tsc --noEmit`. Expected: the file passes; the suite has only the baseline failures; tsc exits 0.
- [ ] **Step 5:** Run `npx tsx scripts/set-office.ts 29.9676043 31.2504469 150` against the local `.env` database (a non-destructive update the owner asked for). Then check that `GET /api/mobile/me` on :3000 with a token from `/api/mobile/login` lists 6 fences.
- [ ] **Step 6:** Commit `feat(mobile): bearer sessions, mobile attendance API, office location script`.

### Task 4: Expo app

**Files:** `mobile/` (create with `npx create-expo-app@latest mobile --template blank-typescript`, then `npx expo install expo-secure-store expo-local-authentication expo-location expo-crypto expo-build-properties` and `npm i @noble/curves@2.5.2`):
- `mobile/app.json`:
  - name "Plan B Attendance", slug `planb-attendance`, Android package `eg.planb.attendance`, iOS bundle id `eg.planb.attendance`;
  - background `#0c1220`;
  - location and Face ID usage strings in Arabic and English;
  - expo-build-properties `android.usesCleartextTraffic: true`;
  - `extra.apiUrl: "http://192.168.1.54:3000"`.
- `mobile/src/api.ts`: fetch wrapper with the base URL from storage or `extra.apiUrl`, and the bearer token from SecureStore (no auth requirement on the token).
- `mobile/src/device-key.ts`:
  - `ensureKey()` makes a new private key with `p256.utils.randomSecretKey()` (random bytes from expo-crypto) and stores it with `SecureStore.setItemAsync(..., { requireAuthentication: true, authenticationPrompt })`;
  - `sign(msg)` reads the key (the fingerprint prompt appears here) and returns the base64url compact signature;
  - the credentialId is stored without auth.
- `mobile/src/geo.ts`: `currentFix()` returns `{lat,lng,accuracy,mocked}` from `Location.getCurrentPositionAsync({accuracy: Highest})`, and `distanceM()` is for display only.
- `mobile/App.tsx` screens, all Plan B navy/teal with the IBM Plex Sans Arabic look approximated with system fonts, Arabic RTL when the phone is Arabic, otherwise English:
  - Sign-in: server address, email, password.
  - Enrol: shown when this device has no key; checks `LocalAuthentication.isEnrolledAsync()` first.
  - Home: name; a status card showing "inside the office" in green or "N m away" in red (refreshed every 15 s); a big Clock in / Clock out button, disabled when outside; the server's error message shown verbatim; the last 14 shifts; sign out.
- `mobile/src/attendance-message.ts`: re-export of `../../src/lib/attendance-message.ts`, so the signed format has one source.

- [ ] **Step 1:** Scaffold, install, write the files. Run `npx tsc --noEmit` in `mobile/`. Expected: exit 0.
- [ ] **Step 2:** Run `npx expo export --platform android` in `mobile/` (bundles the JS and catches import errors). Expected: success.
- [ ] **Step 3:** Commit `feat(mobile): Expo attendance app (sign-in, enrol, fingerprint clock with geofence)`; `mobile/node_modules`, `mobile/android` and `mobile/ios` are git-ignored.

### Task 5: Android test build (APK)

- [ ] **Step 1:** `npx expo prebuild -p android` in `mobile/`. If Gradle refuses JDK 25, point `org.gradle.java.home` at a JDK it accepts (install Temurin 17 or 21 if none exists, and ledger it). Set `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk`.
- [ ] **Step 2:** `cd mobile/android && ./gradlew assembleRelease`. Expected: `app/build/outputs/apk/release/app-release.apk` exists (signed with the template's debug key; fine for side-loading, not for the stores).
- [ ] **Step 3:** Copy it to `D:\CRM\PlanB-Attendance-test.apk` (outside the repo) and record its size.
- [ ] **Step 4:** Check the server is reachable from the LAN: `curl http://192.168.1.54:3000/api/mobile/login` → 4xx JSON. If it times out, the Windows firewall is blocking port 3000; ask the owner before adding a rule.

## Execution handoff

Inline (executing-plans), with one fresh reviewer at the end, as with the last plan.
