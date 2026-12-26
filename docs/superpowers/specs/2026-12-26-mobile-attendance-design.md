# Mobile attendance app with fingerprint and an office geofence

Date: 2026-12-26 · Status: approved by the owner ("ابدا")

## Intent

Employees clock in and out from their own phone, with their own fingerprint, and only while
physically at the company. The owner will publish the app to Google Play and the App Store. Right
now they want a build they can install on a phone to try it. The company's location is the owner's
laptop's location.

## Goals

- A small, attendance-only phone app in the Plan B look. It has:
  - sign-in;
  - one big Clock in / Clock out button;
  - a live location status: inside the office in green, or "X m away" in red with the button
    disabled;
  - the person's recent shifts.
- Every clock-in and clock-out needs the phone's fingerprint (or face) unlock.
- **The server decides the geofence**, not the app. A clock action outside the radius is refused,
  and the reason is shown to the person.
- Close the existing loophole: today an untagged shift (from `/attendance`) skips the geofence. From
  now on, whenever any company has a geofence, every clock-in must be inside one.
- Android: refuse mocked (fake GPS) locations.
- An installable Android test build (APK) now. iOS through TestFlight once an Apple developer
  account exists.

## Non-goals

- No CRM screens in the app.
- No store submission in this round. That needs the owner's developer accounts: Play costs $25 once,
  Apple $99 a year.
- No hosting setup in this round. The test build talks to the laptop over the office Wi-Fi.

## Constraints

- The phone must reach the server. For the test build that is the laptop at
  `http://192.168.1.54:3000` on the same Wi-Fi, so this build allows cleartext HTTP. A store build
  must point at an HTTPS deployment.
- Location is reported by the phone, so it can be faked. Server-side radius and accuracy checks,
  Android mock detection and an audit of every attempt raise the bar, but no phone app can make it
  impossible.

## Approaches considered

1. **Expo (React Native) app in `mobile/`, with a device key gated by the fingerprint (chosen).** One
   codebase for Android and iOS. Android builds locally, because the SDK is already installed. iOS
   can build in Expo's cloud later, so no Mac is needed.
2. **Wrap the web app (Capacitor or a TWA).** Android WebViews don't support passkeys (WebAuthn),
   so the fingerprint flow would not work inside the wrapper, and Apple often rejects thin
   wrappers.
3. **A PWA only.** Fastest, and fingerprint and location work in the phone's browser. But it can't
   go to the App Store and can't detect fake GPS. It stays available as today's web page.

## Design

**Device key.** On first use the app creates a P-256 key pair. The private key is stored in the
phone's secure storage and can only be read after a successful fingerprint or face check
(`expo-secure-store` with `requireAuthentication`). The app sends the public key to the server,
which stores it as an `AttendanceCredential` with `transports: ["app"]` (enrolment, audited).

**Clock action.**
1. The app asks the server for a one-time challenge.
2. It reads the key, which triggers the fingerprint prompt.
3. It gets a fresh high-accuracy location.
4. It signs `challenge|action|lat|lng|accuracy|mocked` and posts all of that.
5. The server checks the signature against the stored public key, uses the challenge once only,
   and applies the geofence rules. It then records the shift with method `PASSKEY_BIOMETRIC`,
   `credentialRef` and the location.

**Geofence rules (server).**
- If the shift's company has a geofence, the location must be inside it, as today.
- If the shift is untagged and any company has a geofence, the location must be inside at least
  one.
- A location reported as mocked is refused.
- A location whose accuracy is worse than the radius is refused ("location too imprecise").

**Office location.** All six companies get the laptop's location (29.96760, 31.25045, Windows
location, accuracy about 9 m) with a starting radius of 150 m. Both stay editable in the existing
company attendance settings.

## Calls I made (the owner can override)

- The app covers attendance only. The office radius starts at 150 m. One location for all six
  companies.
- The test build is an Android APK pointed at the laptop over Wi-Fi.
