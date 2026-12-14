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

   The JS key string is overwritten after use and never stored in state.
3. **Failures** map to typed codes and the Recovery screen:

   | Code | Cause |
   |---|---|
   | `KEY_BLOB_MISSING` | Database exists but the blob is gone |
   | `KEY_INVALIDATED` | Keystore alias gone or permanently invalidated |
   | `UNWRAP_FAILED` | GCM tag mismatch: tampered or corrupt blob |
   | `KEYSTORE_UNAVAILABLE` | Keystore cannot be used |
   | `WRONG_KEY` | Decryption check failed |
   | `MIGRATION_FAILED` | A migration failed |
   | `OPEN_FAILED` | The database could not be opened |

4. **Reset.** Closes the database, deletes `chort.db` (with its WAL/SHM files), deletes the blob and the Keystore alias, then reopens fresh.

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
- **Read-only:** it never opens a file. A source-safety test (`__tests__/nativeSourceSafety.test.js`) fails the build if production Kotlin contains MediaStore `delete/update/insert`, output streams or `android.util.Log`.
- **Row mapping** (`MediaRowMapper`, JVM-tested):
  - `dateTakenMs` = `DATE_TAKEN`, or `DATE_ADDED×1000` when missing.
  - `dateModifiedMs` = `DATE_MODIFIED×1000`.
  - A zero width or height becomes `null`; duration is kept for videos only.
  - `volume` = `VOLUME_NAME` (API 29+), else `external_primary`.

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
