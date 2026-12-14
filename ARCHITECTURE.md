# Chort Architecture (Phase 1)

## Layers

```
┌──────────────────────────────────────────────────────────────┐
│ Screens (src/app, Expo Router)                               │
│ index · scope · scan · settings · licenses · diagnostics(dev) │
├──────────────────────────────────────────────────────────────┤
│ DatabaseProvider (src/state)  open once → useDb()             │
│                               failure → RecoveryView          │
├───────────────┬──────────────────────────────────────────────┤
│ Media logic   │ Data layer (src/db)                           │
│ (src/media)   │ SqlDriver ─ expoDriver (expo-sqlite+SQLCipher)│
│ permissions   │ open/reset · migrations · repositories        │
│ scope · scan  │                                               │
├───────────────┴──────────────────────────────────────────────┤
│ chort-native (Kotlin, modules/chort-native)                   │
│ KeyVault (Android Keystore) · MediaAccess · MediaScanner (RO) │
└──────────────────────────────────────────────────────────────┘
        Android Keystore          MediaStore (read-only)
```

TypeScript owns the logic: what to scan, how to reconcile, what to show. Kotlin owns only what needs Android APIs: Keystore, permission state and MediaStore queries. That split keeps the scan logic unit-testable without a device.

## Key lifecycle

1. **First launch.** `KeyVault.getOrCreateKeyHex(databaseExists=false)`:
   - Generates 32 random bytes with `SecureRandom`.
   - Creates a non-exportable **AES-256-GCM** key `chort_db_kek` in Android Keystore. It tries StrongBox first and falls back to TEE.
   - Encrypts the 32 bytes and writes `[version 1][IV 12][ciphertext 32 + tag 16]` = 61 bytes to `noBackupFilesDir/chort_db_key.bin`. The write is atomic: temp file, then rename.
   - The plaintext buffer is zeroed.
2. **Every launch.** `openChortDatabase()`:
   1. Checks whether `files/SQLite/chort.db` exists.
   2. Asks KeyVault for the key, which unwraps the blob with the Keystore key.
   3. Opens `chort.db` and runs `PRAGMA key = "x'<64 hex>'"` (a raw key, so there is no KDF step).
   4. Proves decryption with `SELECT count(*) FROM sqlite_master`.
   5. Runs `PRAGMA foreign_keys=ON` and `PRAGMA journal_mode=WAL`, then the migrations.
   6. Marks scans left `running` as `failed / INTERRUPTED`.

   JS drops its reference to the key after the `PRAGMA` and never stores it in state. JS strings are immutable, so copies may remain in the heap until garbage collection (see SECURITY.md).
3. **Failures** map to typed codes and the Recovery screen:

   | Code | Cause |
   |---|---|
   | `KEY_BLOB_MISSING` | Database exists but the blob is gone |
   | `KEY_INVALIDATED` | Keystore alias gone or permanently invalidated |
   | `UNWRAP_FAILED` | GCM tag mismatch: tampered or corrupt blob |
   | `KEYSTORE_UNAVAILABLE` | Keystore cannot be used right now (may be transient) |
   | `WRONG_KEY` | Decryption check failed |
   | `MIGRATION_FAILED` | A migration failed |
   | `OPEN_FAILED` | The database could not be opened |
   | `RESET_FAILED` | Reset could not delete the database; the key was kept |

   The Recovery screen offers **Try again** (re-run the open) and **Reset Chort index** (with confirmation).

4. **Reset.**
   1. Closes the database through the driver queue, so queued work finishes first.
   2. Deletes `chort.db` (with its WAL/SHM files).
   3. **Only if the file is gone**, deletes the blob and the Keystore alias. Otherwise it reports `RESET_FAILED` and keeps the key.
   4. Reopens fresh.

## Transactions (important)

expo-sqlite's `withExclusiveTransactionAsync` opens a **new native connection**, which never receives `PRAGMA key` and cannot read a SQLCipher database. Chort therefore runs transactions on the single keyed connection: `BEGIN IMMEDIATE … COMMIT/ROLLBACK`. `expoDriver` **serializes every call** through a promise queue, so no statement can interleave with an open transaction. This was found on the emulator (first launch failed with `MIGRATION_FAILED`) and is covered by `src/db/__tests__/expoDriver.test.ts`.

## Module interfaces

**Native (`modules/chort-native/index.ts`)**

| Function | Returns |
|---|---|
| `getDatabaseKey(databaseExists)` | 64-hex key; rejects with `code` |
| `resetDatabaseKey()` | — |
| `getKeyBacking()` | `strongbox` / `tee` / `software` |
| `databaseExists()` | boolean |
| `getSdkInt()` | number (sync) |
| `getAccessLevel()` | `full` / `partial` / `denied` |
| `queryMediaPage(afterId, bucketIds \| null, limit)` | `{ items: MediaRecord[], lastId \| null }` |
| `listBuckets()` | `{ bucketId, name, count }[]` |
| `getMountedVolumes()` | string[] |
| `readDbHeaderHex()`, `dbFilesContain(marker)` | diagnostics only; read Chort's own db files |

**Access level** (`MediaAccess.level`):
- **API ≥ 33:** `full` if `READ_MEDIA_IMAGES` or `READ_MEDIA_VIDEO` is granted.
- **API ≥ 34:** otherwise `partial` if `READ_MEDIA_VISUAL_USER_SELECTED` is granted.
- **API ≤ 32:** `full` if `READ_EXTERNAL_STORAGE` is granted.
- Otherwise `denied`.

**MediaScanner** queries `MediaStore.Files("external")` for image and video rows.
- **Paging** is keyset (`_id > lastId ORDER BY _id LIMIT n`): Bundle query args on API 30+, sort-order `LIMIT` before that. Thousands of items stream in constant memory without skips or duplicates.
- **Read-only:** it never opens a file. A Jest source-safety test (`__tests__/nativeSourceSafety.test.js`) fails the test suite if production Kotlin contains MediaStore `delete/update/insert`, output streams or `android.util.Log`.
- **Provider failure:** if MediaStore returns no cursor, the call fails with `MEDIASTORE_UNAVAILABLE`, so the scan ends `failed` and nothing is marked missing.
- **Row mapping** (`MediaRowMapper`, JVM-tested):
  - `dateTakenMs` = `DATE_TAKEN`, or `DATE_ADDED×1000` when missing.
  - `dateModifiedMs` = `DATE_MODIFIED×1000`.
  - A zero width or height becomes `null`; duration is kept for videos only.
  - `volume` = `VOLUME_NAME` (API 29+). Below API 29 it is derived from the file path: `/storage/1A2B-3C4D/…` becomes `1a2b-3c4d`, anything else `external_primary`. Mounted volumes come from `StorageManager`, so items on a removed SD card are not marked missing. The below-29 path has JVM tests only; there was no API 24–28 device or emulator run.

## Scan algorithm (`src/media/scan.ts`)

1. `getAccessLevel()` → record a row in `permissions`.
2. `resolveScope(level, savedScope)`:
   - `partial` → scan what the user selected.
   - `denied` → `ScanError('DENIED')`.
   - `full` → the saved `all` or `buckets` scope, else `ScanError('SCOPE_REQUIRED')`. So "Allow all" never auto-indexes.
3. Start a `scan_jobs` row (`running`).
4. Loop `queryMediaPage(lastId, bucketIds, 500)`. Each page is upserted in **one transaction**, keyed on `(volume, media_store_id)`; the upsert sets `accessible`, `last_seen_at` and `last_scan_job_id`. The abort signal is checked between pages.
5. **Only if the scan completed:** `markUnseen` sets in-scope rows not seen by this job to `missing` (full access) or `revoked` (partial). Rows on **unmounted volumes** are left alone (a removed SD card is not "missing").
6. Finish the job as `completed`, `cancelled` (no reconciliation) or `failed` (with an error code; rows already written are kept).

`applyScopeChange(next)` saves the scope. Narrowing to albums deletes other albums' index rows only.

**One scan at a time.**
- `runScan` refuses to start while another scan is running (`ALREADY_RUNNING`), because overlapping scans could mark each other's freshly seen items as missing.
- Scope changes are refused during a scan.
- Leaving the Scan screen cancels the scan.

## Permissions flow (`src/media/permissions.ts`)

| Android | Requested |
|---|---|
| 14+ | `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED` (the system shows "Select photos and videos / Allow all / Don't allow") |
| 13 | `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO` |
| ≤12 | `READ_EXTERNAL_STORAGE` |

If Android answers `never_ask_again` and access is still denied, the onboarding screen offers **Open settings** (`Linking.openSettings()`).

## Extension points for later phases

- **Schema.** New tables reference `media_items(id) ON DELETE CASCADE`, so Clear index removes derived data in the same statement. `content_hash` is reserved for duplicate detection. See [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).
- **Native functions.** New functions go in `ChortNativeModule.kt` and stay **read-only**, enforced by the source-safety test, until a phase explicitly adds deletion with its own consent flow.
- **Thumbnails.** These need a solution for React Native's disk image cache first (see SECURITY.md).
