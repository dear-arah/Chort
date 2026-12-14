import type { SqlDriver } from '../driver';
import type { ScanCounts, ScanJobStatus, ScanScope } from '../types';

export async function start(db: SqlDriver, scope: ScanScope['mode'], now: number): Promise<number> {
  return (await db.run("INSERT INTO scan_jobs (scope, status, started_at) VALUES (?, 'running', ?)", [scope, now])).lastInsertRowId;
}

export async function finish(
  db: SqlDriver,
  id: number,
  status: Exclude<ScanJobStatus, 'running'>,
  counts: ScanCounts,
  now: number,
  errorCode?: string
): Promise<void> {
  await db.run(
    `UPDATE scan_jobs SET status = ?, finished_at = ?, items_seen = ?, items_added = ?,
       items_updated = ?, items_missing = ?, error_code = ? WHERE id = ?`,
    [status, now, counts.seen, counts.added, counts.updated, counts.missing, errorCode ?? null, id]
  );
}
