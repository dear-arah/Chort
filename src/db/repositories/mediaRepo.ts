import type { SqlDriver, SqlParam } from '../driver';
import type { AccessStatus, MediaItem, MediaRecord } from '../types';

interface Row {
  id: number;
  media_store_id: number;
  volume: string;
  uri: string;
  media_type: MediaItem['mediaType'];
  mime_type: string | null;
  display_name: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  date_taken_ms: number | null;
  date_modified_ms: number | null;
  bucket_id: string | null;
  bucket_name: string | null;
  access_status: AccessStatus;
  first_indexed_at: number;
  last_seen_at: number;
  last_scan_job_id: number | null;
}

const toItem = (r: Row): MediaItem => ({
  id: r.id,
  mediaStoreId: r.media_store_id,
  volume: r.volume,
  uri: r.uri,
  mediaType: r.media_type,
  mimeType: r.mime_type,
  displayName: r.display_name,
  sizeBytes: r.size_bytes,
  width: r.width,
  height: r.height,
  durationMs: r.duration_ms,
  dateTakenMs: r.date_taken_ms,
  dateModifiedMs: r.date_modified_ms,
  bucketId: r.bucket_id,
  bucketName: r.bucket_name,
  accessStatus: r.access_status,
  firstIndexedAt: r.first_indexed_at,
  lastSeenAt: r.last_seen_at,
  lastScanJobId: r.last_scan_job_id,
});

const placeholders = (n: number) => Array(n).fill('?').join(', ');

const UPSERT = `
  INSERT INTO media_items (
    media_store_id, volume, uri, media_type, mime_type, display_name, size_bytes,
    width, height, duration_ms, date_taken_ms, date_modified_ms, bucket_id, bucket_name,
    access_status, first_indexed_at, last_seen_at, last_scan_job_id
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'accessible', ?, ?, ?)
  ON CONFLICT (volume, media_store_id) DO UPDATE SET
    uri = excluded.uri, media_type = excluded.media_type, mime_type = excluded.mime_type,
    display_name = excluded.display_name, size_bytes = excluded.size_bytes,
    width = excluded.width, height = excluded.height, duration_ms = excluded.duration_ms,
    date_taken_ms = excluded.date_taken_ms, date_modified_ms = excluded.date_modified_ms,
    bucket_id = excluded.bucket_id, bucket_name = excluded.bucket_name,
    access_status = 'accessible', last_seen_at = excluded.last_seen_at,
    last_scan_job_id = excluded.last_scan_job_id`;

/** Inserts or refreshes one page of records. Call inside a transaction. */
export async function upsertPage(
  tx: SqlDriver,
  records: MediaRecord[],
  scanJobId: number,
  now: number
): Promise<{ added: number; updated: number }> {
  let added = 0;
  let updated = 0;
  for (const r of records) {
    const existing = await tx.get<{ id: number }>('SELECT id FROM media_items WHERE volume = ? AND media_store_id = ?', [
      r.volume,
      r.mediaStoreId,
    ]);
    await tx.run(UPSERT, [
      r.mediaStoreId, r.volume, r.uri, r.mediaType, r.mimeType, r.displayName, r.sizeBytes,
      r.width, r.height, r.durationMs, r.dateTakenMs, r.dateModifiedMs, r.bucketId, r.bucketName,
      now, now, scanJobId,
    ]);
    if (existing) updated++;
    else added++;
  }
  return { added, updated };
}

/**
 * Marks in-scope items the scan did not see. Items on unmounted volumes are
 * left alone (a removed SD card is not "missing").
 */
export async function markUnseen(
  tx: SqlDriver,
  opts: { scanJobId: number; status: 'missing' | 'revoked'; mountedVolumes: string[]; bucketIds: string[] | null }
): Promise<number> {
  if (opts.mountedVolumes.length === 0) return 0;
  const params: SqlParam[] = [opts.status, opts.scanJobId, ...opts.mountedVolumes, opts.status];
  let sql = `UPDATE media_items SET access_status = ?
    WHERE (last_scan_job_id IS NULL OR last_scan_job_id != ?)
      AND volume IN (${placeholders(opts.mountedVolumes.length)})
      AND access_status != ?`;
  if (opts.bucketIds) {
    if (opts.bucketIds.length === 0) return 0;
    sql += ` AND bucket_id IN (${placeholders(opts.bucketIds.length)})`;
    params.push(...opts.bucketIds);
  }
  return (await tx.run(sql, params)).changes;
}

export async function removeBuckets(tx: SqlDriver, bucketIds: string[]): Promise<number> {
  if (bucketIds.length === 0) return 0;
  return (await tx.run(`DELETE FROM media_items WHERE bucket_id IN (${placeholders(bucketIds.length)})`, bucketIds)).changes;
}

export async function removeNotInBuckets(tx: SqlDriver, bucketIds: string[]): Promise<number> {
  if (bucketIds.length === 0) return (await tx.run('DELETE FROM media_items')).changes;
  return (
    await tx.run(
      `DELETE FROM media_items WHERE bucket_id IS NULL OR bucket_id NOT IN (${placeholders(bucketIds.length)})`,
      bucketIds
    )
  ).changes;
}

export async function list(db: SqlDriver, opts: { limit: number; offset: number }): Promise<MediaItem[]> {
  const rows = await db.all<Row>('SELECT * FROM media_items ORDER BY date_taken_ms DESC, id DESC LIMIT ? OFFSET ?', [
    opts.limit,
    opts.offset,
  ]);
  return rows.map(toItem);
}

export async function count(db: SqlDriver): Promise<{ total: number; accessible: number; missing: number; revoked: number }> {
  const r = await db.get<{ total: number; accessible: number | null; missing: number | null; revoked: number | null }>(
    `SELECT count(*) AS total,
       sum(access_status = 'accessible') AS accessible,
       sum(access_status = 'missing') AS missing,
       sum(access_status = 'revoked') AS revoked
     FROM media_items`
  );
  return { total: r?.total ?? 0, accessible: r?.accessible ?? 0, missing: r?.missing ?? 0, revoked: r?.revoked ?? 0 };
}

/** Empties Chort's index. Deletes database rows only; never touches media files. Settings are kept. */
export async function clearIndex(db: SqlDriver): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM media_items');
    await tx.run('DELETE FROM scan_jobs');
    await tx.run('DELETE FROM permissions');
  });
}
