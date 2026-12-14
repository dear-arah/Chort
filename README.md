# Chort

Chort is an Android-first, privacy-first gallery organizer. It indexes the screenshots, photos and videos **you choose**, entirely on your device. Its index is encrypted, and the release app has no network permission.

**Status: Phase 1 complete — secure foundation and local media indexing.** Phase 1 reads only metadata. There is no OCR, AI classification, search, chat, album suggestions or deletion yet.

## What Phase 1 does

- **Gallery access.** It asks for photo and video access using Android's own permission dialog.
  - On **Android 14+** the user can choose "Select photos and videos" (partial access) or "Allow all".
  - On **Android 13 and lower** access is all-or-nothing, as Android allows.
- **Album choice.** With full access, Chort indexes **nothing** until the user picks albums or "Everything".
- **Metadata only.** Each scan reads, without opening or changing any file:
  - identifier, URI, type, MIME type, name, size
  - width/height, video duration
  - date taken, date modified
  - album
- **Access status.** Each item is marked `accessible`, `missing` (deleted) or `revoked` (no longer shared).
- **Encrypted index.** The index is stored in a **SQLCipher-encrypted** SQLite database in app-private storage. Its random 256-bit key is wrapped by **Android Keystore**.
- **Index controls.**
  - **Clear index** empties the index.
  - **Reset Chort index** deletes the database and its key.
  - Neither touches photos or videos.

## Requirements

| Tool | Version used |
|---|---|
| Node.js | 24.x (Jest tests use the built-in `node:sqlite`, Node ≥ 22.5) |
| JDK | Android Studio's bundled JBR 25 builds this project (Gradle 9.4.1). JDK 17 also works. |
| Android SDK | compileSdk 37, build-tools 37, NDK 27.1 (installed by Gradle) |
| Expo SDK | 58 (React Native 0.88, React 19.3) |
| Android | **minSdk 24 (Android 7.0)**, targetSdk 36 |

## Running

```bash
npm install
npx expo prebuild -p android        # generates android/ (git-ignored)
npx expo run:android                 # debug build on a connected device/emulator
```

Release build (debug-signed, for local testing only):

```bash
cd android && ./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

## Tests

```bash
npm test                              # Jest: 85 tests (DB, migrations, repositories, scan logic, UI, plugin)
npx tsc --noEmit                      # type check
scripts/verify-release-permissions.sh # builds release APK; fails if INTERNET or WRITE_EXTERNAL_STORAGE present
cd android && ./gradlew :chort-native:testDebugUnitTest :chort-native:connectedDebugAndroidTest   # Kotlin (needs a device)
```

Device and emulator results are in [PHASE_1_TEST_REPORT.md](PHASE_1_TEST_REPORT.md).

## Project layout

```
src/app/            screens (Expo Router): index, scope, scan, settings, licenses, diagnostics (dev only)
src/db/             SqlDriver, SQLCipher open/reset, migrations, repositories
src/media/          permissions, scope rules, scan orchestration
src/security/       redacting logger
src/state/          DatabaseProvider (open once, recovery on failure)
src/components/     UI kit, RecoveryView
src/licenses/       third-party notices shown in the app
modules/chort-native/  Kotlin: KeyVault (Keystore), MediaAccess, read-only MediaScanner
plugins/            Expo config plugin hardening the Android manifest
scripts/            license list, release permission check, device test helpers
test/               Jest helpers (node:sqlite driver, fakes, fixtures)
```

More detail: [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

## Dependencies and licenses

### Runtime dependencies (`package.json`)

| Package | Version | License | Why |
|---|---|---|---|
| expo | 58.1.x | MIT | App framework, module system |
| expo-router | 58.1.x | MIT | Navigation (template default) |
| expo-constants, expo-linking | 58.0.x | MIT | Required by expo-router |
| expo-splash-screen, expo-status-bar, expo-system-ui | 58.0.x | MIT | Template app shell |
| **expo-sqlite** | 58.0.19 | MIT | SQLite with **SQLCipher** enabled (`useSQLCipher: true`) |
| react / react-native | 19.3.0 / 0.88.2 | MIT | UI runtime |
| react-native-safe-area-context, react-native-screens | 5.11 / 4.31 | MIT | Required by expo-router |

Transitive native libraries in the APK come from Expo and expo-router, and all are MIT. They include react-native-reanimated, react-native-worklets and react-native-gesture-handler. They cannot be removed without dropping expo-router.

### Native libraries bundled by expo-sqlite

| Library | Version | License | Notes |
|---|---|---|---|
| **SQLCipher Community Edition** | 4.17.0 | BSD-style (Zetetic LLC) | Commercial use allowed. **The copyright notice and license must be shown in the app and documentation**: see the in-app *Open-source licenses* screen and `src/licenses/notices.ts`. |
| SQLite | 3.53.3 | Public domain | Inside SQLCipher |
| OpenSSL (libcrypto) | 3.3.2 | Apache-2.0 | SQLCipher's crypto provider, `libcrypto.so` in the APK |

### Dev dependencies

jest, jest-expo, @testing-library/react-native, @types/jest, @types/node, @types/react and typescript, all MIT or Apache-2.0. They are not shipped in the app.

### Full tree

Run `node scripts/list-licenses.mjs`. At the end of Phase 1 the npm tree has 356 packages: MIT 317, ISC 16, BlueOak-1.0.0 9, BSD-3-Clause 7, Apache-2.0 4, BSD-2-Clause 2, 0BSD 1. **No copyleft or unknown licenses.**

The list is a superset of what ships. npm counts some dev tools, such as Jest via an optional peer of expo-router, but Metro bundles only code the app imports.

**Not used:** no analytics, advertising or crash-reporting SDKs, and no `expo-updates`. There are no cloud services and no backend.

## Project license

**Not yet chosen.** The repository owner has not selected a license for Chort itself. Until one is added, all rights are reserved by default.
