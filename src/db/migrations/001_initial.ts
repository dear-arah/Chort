import type { Migration } from '../migrate';

// Schema v1. See DATABASE_SCHEMA.md. Future tables (ocr_text, classifications,
// embeddings, video_frames, albums, album_items, duplicate_groups) reference
// media_items(id) ON DELETE CASCADE.
export const initial: Migration = {
  version: 1,
  async up(tx) {
    await tx.exec(`
      CREATE TABLE scan_jobs (
        id             INTEGER PRIMARY KEY,
        scope          TEXT    NOT NULL CHECK (scope IN ('partial','buckets','all')),
        status         TEXT    NOT NULL CHECK (status IN ('running','completed','failed','cancelled')),
        started_at     INTEGER NOT NULL,
        finished_at    INTEGER,
        items_seen     INTEGER NOT NULL DEFAULT 0,
        items_added    INTEGER NOT NULL DEFAULT 0,
        items_updated  INTEGER NOT NULL DEFAULT 0,
        items_missing  INTEGER NOT NULL DEFAULT 0,
        error_code     TEXT
      );
      CREATE INDEX idx_scan_jobs_started ON scan_jobs(started_at DESC);

      CREATE TABLE media_items (
        id               INTEGER PRIMARY KEY,
        media_store_id   INTEGER NOT NULL,
        volume           TEXT    NOT NULL DEFAULT 'external_primary',
        uri              TEXT    NOT NULL UNIQUE,
        media_type       TEXT    NOT NULL CHECK (media_type IN ('image','video')),
        mime_type        TEXT,
        display_name     TEXT,
        size_bytes       INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
        width            INTEGER,
        height           INTEGER,
        duration_ms      INTEGER,
        date_taken_ms    INTEGER,
        date_modified_ms INTEGER,
        bucket_id        TEXT,
        bucket_name      TEXT,
        access_status    TEXT    NOT NULL DEFAULT 'accessible'
                         CHECK (access_status IN ('accessible','missing','revoked')),
        content_hash     TEXT,
        first_indexed_at INTEGER NOT NULL,
        last_seen_at     INTEGER NOT NULL,
        last_scan_job_id INTEGER REFERENCES scan_jobs(id) ON DELETE SET NULL,
        UNIQUE (volume, media_store_id)
      );
      CREATE INDEX idx_media_type_date ON media_items(media_type, date_taken_ms DESC);
      CREATE INDEX idx_media_status    ON media_items(access_status);
      CREATE INDEX idx_media_bucket    ON media_items(bucket_id);
      CREATE INDEX idx_media_hash      ON media_items(content_hash) WHERE content_hash IS NOT NULL;

      CREATE TABLE permissions (
        id            INTEGER PRIMARY KEY,
        access_level  TEXT    NOT NULL CHECK (access_level IN ('full','partial','denied')),
        sdk_int       INTEGER NOT NULL,
        checked_at    INTEGER NOT NULL
      );
      CREATE INDEX idx_permissions_checked ON permissions(checked_at DESC);

      CREATE TABLE app_settings (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  },
};
