# Lead Group: building the apps

| File | For | How |
|---|---|---|
| **APK** (test) | install directly on an Android phone | local: `cd mobile && npx expo prebuild -p android && npm run apk:local` (needs Java 17 and the Android SDK) · or cloud: `npm run apk:cloud` |
| **EXE** (test / office PCs) | Windows | `powershell -ExecutionPolicy Bypass -File desktop\build.ps1` → `D:\CRM\Lead Group.exe` |
| **AAB** (release) | Google Play Console | `cd mobile && npm run aab:cloud` (Expo's build service creates and keeps the Play upload key) |
| **IPA** (release) | App Store Connect / TestFlight | `cd mobile && npm run ipa:cloud` (needs an Apple Developer account, $99/year; no Mac needed) |

## The Windows EXE

When `Lead Group.exe` is first opened from a download, it installs itself for that Windows user:
- it copies itself to `%LOCALAPPDATA%\Programs\Lead Group` (no admin rights needed);
- it adds a desktop shortcut and a Start-menu shortcut;
- it then opens.

The exe is not code-signed, so Windows SmartScreen shows "Windows protected your PC" the first time. Choose **More info → Run anyway**. Removing that warning needs a code-signing certificate.

`Lead Group.exe` is a small launcher (about 100 KB). It opens the site in its own app window in
Microsoft Edge, with its own icon and taskbar entry. Fingerprint, Face ID and Windows Hello work there
exactly as in the browser.

To point it at a different server, put a `server.txt` next to the exe whose first line is the address,
for example `https://crm.example.com`. The default is `http://192.168.1.54:3000`.

## Before a store release (AAB / IPA)

1. **Server.** Host the server on HTTPS and set `EXPO_PUBLIC_API_URL` in `mobile/eas.json` →
   `build.release.env`.
2. **Remove the test-only settings** from `mobile/app.json`:
   - `"usesCleartextTraffic": true` (the `expo-build-properties` plugin);
   - `extra.apiUrl`.
3. **Fix the server address.** The sign-in screen's server field should not be editable in a store
   build.
4. **First cloud build.**
   - Run `npx eas-cli@latest login` (free Expo account).
   - Then run `npx eas-cli@latest init` inside `mobile/` once.
   - It writes the project id into `app.json`.
5. **App id.** `com.leadgroup.app` on both stores. It cannot be changed after the first upload.
6. **Version numbers.** Raise `version` and `android.versionCode` / `ios.buildNumber` for every
   upload.
7. **Store listings.** The privacy policy must mention location (checked only when clocking in or
   out) and biometrics (they never leave the phone).

## Signing

- **Local `apk:local`.** Signs with the template's debug key: fine for side-loading, rejected by
  Google Play.
- **`aab:cloud` / `ipa:cloud`.** Expo's build service generates and stores the real signing keys.
  Download a backup with `npx eas-cli credentials` and keep it outside git.
