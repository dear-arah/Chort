# Chort Database Schema (v1)

- **Engine:** SQLite 3.53.3 inside **SQLCipher 4.17.0** (expo-sqlite), with SQLCipher 4 defaults for page encryption and HMAC.
- **File:** `<app files>/SQLite/chort.db`, plus `-wal` and `-shm`. It is app-private (mode 600) and excluded from backup.
- **Key:** a 256-bit raw key, Keystore-wrapped (see SECURITY.md).
- **Pragmas set on every open:** `foreign_keys = ON`, `journal_mode = WAL`.
- **Version:** `PRAGMA user_version` = 1.

## Tables

### media_items — one row per indexed image or video

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | Chort's own id; future tables reference it |
| media_store_id | INTEGER NOT NULL | MediaStore `_ID` |
| volume | TEXT NOT NULL DEFAULT 'external_primary' | MediaStore `VOLUME_NAME` (API 29+) |
| uri | TEXT NOT NULL **UNIQUE** | `content://media/<volume>/{images\|video}/media/<id>` |
| media_type | TEXT NOT NULL **CHECK** in ('image','video') | |
| mime_type | TEXT | |
| display_name | TEXT | Filename as reported by MediaStore |
| size_bytes | INTEGER **CHECK** ≥ 0 or NULL | |
| width, height | INTEGER | NULL when MediaStore reports 0 or nothing |
| duration_ms | INTEGER | Videos only |
| date_taken_ms | INTEGER | Creation date: `DATE_TAKEN`, else `DATE_ADDED`×1000 |
| date_modified_ms | INTEGER | `DATE_MODIFIED`×1000 |
| bucket_id, bucket_name | TEXT | Album |
| access_status | TEXT NOT NULL DEFAULT 'accessible' **CHECK** in ('accessible','missing','revoked') | `missing` = deleted while access was full. `revoked` = no longer shared (partial or denied). |
| content_hash | TEXT | **Reserved** for duplicate detection; always NULL in Phase 1 |
| first_indexed_at | INTEGER NOT NULL | ms epoch |
| last_seen_at | INTEGER NOT NULL | ms epoch |
| last_scan_job_id | INTEGER → scan_jobs(id) ON DELETE SET NULL | |
| | **UNIQUE (volume, media_store_id)** | Upsert key |

Indexes: `idx_media_type_date (media_type, date_taken_ms DESC)`, `idx_media_status (access_status)`, `idx_media_bucket (bucket_id)`, `idx_media_hash (content_hash) WHERE content_hash IS NOT NULL` (partial index).

### permissions — history of observed access levels

| Column | Type |
|---|---|
| id | INTEGER PK |
| access_level | TEXT NOT NULL CHECK in ('full','partial','denied') |
| sdk_int | INTEGER NOT NULL |
| checked_at | INTEGER NOT NULL |

Index: `idx_permissions_checked (checked_at DESC)`. A row is written at the start of every scan.

### scan_jobs — one row per scan

| Column | Type |
|---|---|
| id | INTEGER PK |
| scope | TEXT NOT NULL CHECK in ('partial','buckets','all') |
| status | TEXT NOT NULL CHECK in ('running','completed','failed','cancelled') |
| started_at, finished_at | INTEGER |
| items_seen, items_added, items_updated, items_missing | INTEGER NOT NULL DEFAULT 0 |
| error_code | TEXT: a code only, never paths or URIs |

Index: `idx_scan_jobs_started (started_at DESC)`. Jobs still `running` at the next app start become `failed` with code `INTERRUPTED`.

### app_settings — key/value settings

| Column | Type |
|---|---|
| key | TEXT PK (Phase 1: `scanScope`) |
| value | TEXT NOT NULL (JSON) |
| updated_at | INTEGER NOT NULL |

`scanScope` is one of `{"mode":"all"}` or `{"mode":"buckets","bucketIds":[…]}`. Partial access ignores it.

## What "Clear index" and "Reset" do

| Action | Deletes | Keeps |
|---|---|---|
| **Clear index** | all rows in `media_items`, `scan_jobs`, `permissions` (one transaction) | `app_settings`, the key, **all photos and videos** |
| **Reset Chort index** | the database file (and WAL/SHM), the wrapped key, the Keystore alias | **all photos and videos** |
| **Deselect an album** | that album's `media_items` rows | everything else, **all photos and videos** |

No code path in Chort can delete, modify or move media.

## Migrations

- Numbered TypeScript migrations live in `src/db/migrations/`, tracked with `PRAGMA user_version`.
- Each migration runs in **one transaction together with its version bump**. On error it rolls back fully and surfaces `MIGRATION_FAILED` (Recovery screen). Tests cover rollback and data preservation.
- To add one: create `00N_name.ts` exporting `{ version: N, up(tx) }` and append it to `migrations/index.ts`. Never edit a shipped migration.

## Planned future tables (not created in Phase 1)

Each references `media_items(id) ON DELETE CASCADE`.

| Table | Purpose |
|---|---|
| `ocr_text` | Extracted text, language, engine version |
| `classifications` | Label, confidence, model id/version |
| `embeddings` | Vector BLOB, dimension, model id/version |
| `video_frames` | Sampled frame timestamps, linked to OCR/classification rows |
| `albums`, `album_items` | Chort's own (virtual) albums; never moves files |
| `duplicate_groups` | Groups built from `content_hash` and perceptual hashes |
