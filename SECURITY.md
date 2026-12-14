# Chort Security (Phase 1)

Every measure below names the test that verifies it. **Status** is what was actually observed. Full results: [PHASE_1_TEST_REPORT.md](PHASE_1_TEST_REPORT.md).

## Threat model

| Protects against | Does not protect against |
|---|---|
| Someone copying Chort's files off the phone (backup, adb, forensic image of app data): the index is encrypted | A rooted or compromised phone while Chort is running (memory, hooks) |
| Cloud backup or device transfer leaking the index | Someone who knows the screen lock and uses the phone |
| Chort leaking data over the network | Malicious OS or firmware |
| Chort modifying or deleting the user's media | The user's own gallery apps |
| Logs leaking filenames, URIs or keys | Shoulder-surfing the screen |

## Measures

### Encryption at rest
- **Measure:** The index is a **SQLCipher 4.17.0** database (AES-256, per-page HMAC), stored in `files/SQLite/chort.db` (mode 600).
  - **Verified by:** on device, the header is random bytes, not `SQLite format 3`; plain `sqlite3` says "file is not a database"; no fixture names or MIME types appear in plain text in the db or WAL; the self-test also checks that a random marker row is not readable in either file.
  - **Status:** PASS on the API 34 emulator.
- **Measure:** A wrong key cannot open the database.
  - **Verified by:** the diagnostics self-test; `open.test.ts` maps it to `WRONG_KEY`.
  - **Status:** PASS.
- **Measure:** The WAL file is encrypted too.
  - **Verified by:** the marker check over `chort.db-wal`, plus a copy-and-grep of the WAL.
  - **Status:** PASS.

### Key protection
- **Measure:** The 256-bit key comes from `SecureRandom` and is never hardcoded.
  - **Verified by:** `KeyVaultTest.createsHexKeyOf64Chars`; `resetRemovesBlobAndAliasThenNewKeyDiffers`.
  - **Status:** PASS (instrumented).
- **Measure:** The key is stored only **wrapped** by a non-exportable AES-256-GCM key in Android Keystore (StrongBox if available, else TEE).
  - **Verified by:** `blobDoesNotContainPlaintextKey` (searches the 61-byte blob for the key bytes); `reportsHardwareBacking`.
  - **Status:** PASS. The emulator reports `software` backing because emulators have no TEE; a real phone is expected to report `tee` or `strongbox`.
- **Measure:** A tampered blob, deleted alias or missing blob gives a typed error and the Recovery screen, never a silent empty index.
  - **Verified by:** `throwsUnwrapFailedWhenBlobTampered`, `throwsKeyInvalidatedWhenAliasDeleted`, `throwsKeyBlobMissingWhenDbExistsButBlobMissing`; on device, deleting the blob showed `KEY_BLOB_MISSING`, then a confirmed reset.
  - **Status:** PASS.
- **Measure:** The key is used once per launch and not retained in JS state.
  - **Verified by:** code review (`open.ts` drops its reference; `DatabaseProvider` holds only the connection). JS strings are immutable, so the key string and the `PRAGMA` SQL text may persist in the heap until garbage collection.
  - **Status:** not automatically testable; see residual risks.

### No backup of app data
- **Measure:** `allowBackup=false`, `fullBackupContent=false`, and `dataExtractionRules` exclude every domain from cloud backup and device transfer.
- **Measure:** The key blob lives in `noBackupFilesDir`.
- **Verified by:** `securityPlugin.test.js`; the generated manifest; `KeyVaultTest.blobLivesInNoBackupFilesDir`.
- **Status:** PASS (configuration). An actual backup or restore cycle was not run.

### No network
- **Measure:** The **release** build has no `INTERNET` permission, stripped by a release-only manifest overlay. Without it, Android blocks socket creation for the app.
  - **Verified by:** `scripts/verify-release-permissions.sh` (aapt dump); `dumpsys package` on the emulator lists only media permissions.
  - **Status:** PASS.
- **Measure:** No network use at runtime.
  - **Verified by:** netstats counters for Chort's UID were identical before and after a full session; the full flow works in airplane mode.
  - **Status:** PASS. A ~10 MB counter in a 2-hour statistics bucket that began **before** Chort was installed could not be attributed (see the test report).
- **Measure:** No analytics, ads, crash reporting or OTA updates.
  - **Verified by:** dependency review; `npm ls`; `list-licenses.mjs`.
  - **Status:** PASS.
- **Note:** **Debug and dev builds keep `INTERNET`** so they can reach the Metro bundler. Never distribute a debug build.

### Minimal permissions
- **Measure:** Only these are requested:
  - Android 14+: `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED`
  - Android 13: `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`
  - Android ≤12: `READ_EXTERNAL_STORAGE` (`maxSdkVersion 32`)
- **Measure:** `WRITE_EXTERNAL_STORAGE` (merged in by expo-file-system), `SYSTEM_ALERT_WINDOW` and `VIBRATE` are removed.
- **Verified by:** `securityPlugin.test.js`; the release APK permission dump; the system Settings page listing only "Photos and videos".
- **Status:** PASS.

### Originals are never modified
- **Measure:** The native code has **no** MediaStore write, update, insert or delete calls and no output streams. It reads cursor rows only and never opens media files.
  - **Verified by:** `nativeSourceSafety.test.js` (a Jest test that fails the suite on such calls); on device, the sha256 of every fixture was identical before scanning, after scanning and after Clear index.
  - **Status:** PASS.
- **Measure:** Clear index, album deselection and Reset delete **database rows and Chort's own files only**. Reset keeps the key if the database file cannot be deleted (`RESET_FAILED`), so a database is never left behind without its key.
  - **Verified by:** `repositories.test.ts`, `open.test.ts`; on device, the fixtures were still in MediaStore after Clear and Reset.
  - **Status:** PASS.

### No private data in logs
- **Measure:** A single `logger` accepts an event code plus numbers or booleans only. Strings are a type error, and it is silent in release builds. Kotlin uses no `android.util.Log`. Error messages carry codes, never paths.
- **Verified by:** `logger.test.ts` (including a `@ts-expect-error` for strings); `nativeSourceSafety.test.js`.
- **Status:** PASS.

### Temporary files and copies
- **Measure:** Phase 1 creates no temp files, copies or thumbnails. The library is **text-only**, because React Native's image pipeline (Fresco) would write decoded images to an unencrypted disk cache.
- **Verified by:** code review; there is no `<Image>` for media.
- **Status:** PASS by construction.

## Recorded decisions and trade-offs

1. **Full gallery permission below Android 14.** This is the owner's decision. It replaces the original "no unrestricted gallery access" rule, because Android 13 and lower have no partial access. Chort still indexes **nothing** until the user picks albums or "Everything". Google Play will require a photo and video permissions declaration before publication.
2. **The key passes through JavaScript memory once per launch.** This comes from the owner-approved architecture (expo-sqlite takes the key as SQL). The alternative, an all-Kotlin database, was declined as roughly 2× the native code. Exploiting it needs a rooted or instrumented device, which already exposes the gallery itself.
3. **No biometric or credential binding on the Keystore key.** Unlocking the phone is enough. The database and blob are in credential-encrypted storage, so they are readable only **after the first unlock since boot**.
4. **Android 14 re-selection is additive.** Picking photos again cannot remove earlier picks. Removing access requires system Settings → Photos and videos. This is observed platform behavior.
5. **Transactions share the keyed connection.** expo-sqlite's exclusive transactions open an unkeyed connection, so Chort serializes all database calls on one connection instead (see ARCHITECTURE.md).

## Outstanding risks

| Risk | Severity | Mitigation / next step |
|---|---|---|
| Key string lives briefly in the JS heap (Hermes may keep copies until GC) | Medium | Accepted (decision 2). Revisit with a native-keyed connection if expo-sqlite gains a key option. |
| Release builds are signed with the **debug** keystore (Expo template default) | High for distribution | Create a private upload key (never committed; `.gitignore` covers `*.jks` and `*.keystore`) before any release. |
| SQLCipher log device: SQLCipher may log errors to logcat | Low | No key or data is logged by Chort. Consider setting `PRAGMA cipher_log_level = NONE` in Phase 2. |
| Physical-device checks of hardware-backed keys are pending until the owner's phone is connected | Medium | See the test report. |
| No backup/restore or device-transfer test was performed | Low | Configuration verified. A restore test would need a Google account on the test device. |
| Emulator netstats entry (~10 MB) not attributed | Low | The build cannot open sockets; counters did not move during use. Re-check on a physical device. |
| `react-native-worklets`, `reanimated` and `gesture-handler` ship as transitive native libraries | Low | Required by expo-router; MIT; no network code paths used. |
