import type { SqlDriver } from '../db/driver';
import * as mediaRepo from '../db/repositories/mediaRepo';
import * as permissionsRepo from '../db/repositories/permissionsRepo';
import * as scanJobsRepo from '../db/repositories/scanJobsRepo';
import * as settingsRepo from '../db/repositories/settingsRepo';
import type { AccessLevel, MediaRecord, ScanCounts, ScanScope } from '../db/types';
import { logger } from '../security/logger';
import { resolveScope } from './scope';

export interface ScanNative {
  getAccessLevel(): Promise<AccessLevel>;
  getSdkInt(): number;
  queryMediaPage(afterId: number, bucketIds: string[] | null, limit: number): Promise<{ items: MediaRecord[]; lastId: number | null }>;
  getMountedVolumes(): Promise<string[]>;
}

export interface ScanResult extends ScanCounts {
  jobId: number;
  status: 'completed' | 'failed' | 'cancelled';
  errorCode?: string;
}

export type ScanErrorCode = 'SCOPE_REQUIRED' | 'DENIED' | 'ALREADY_RUNNING';

export class ScanError extends Error {
  readonly code: ScanErrorCode;
  constructor(code: ScanErrorCode) {
    super(code);
    this.name = 'ScanError';
    this.code = code;
  }
}

export interface ScanOptions {
  signal?: AbortSignal;
  pageSize?: number;
  now?: () => number;
  onProgress?: (seen: number) => void;
}

let scanInFlight = false;

/** True while a scan is running (used to keep scope changes and scans from overlapping). */
export const isScanRunning = () => scanInFlight;

/**
 * Reads metadata page by page (read-only) and reconciles the index.
 * Only one scan may run at a time: overlapping scans could mark each other's
 * freshly seen items as missing.
 */
export async function runScan(db: SqlDriver, native: ScanNative, opts: ScanOptions = {}): Promise<ScanResult> {
  if (scanInFlight) throw new ScanError('ALREADY_RUNNING');
  scanInFlight = true;
  try {
    return await runScanExclusive(db, native, opts);
  } finally {
    scanInFlight = false;
  }
}

async function runScanExclusive(db: SqlDriver, native: ScanNative, opts: ScanOptions): Promise<ScanResult> {
  const now = opts.now ?? Date.now;
  const pageSize = opts.pageSize ?? 500;

  const level = await native.getAccessLevel();
  await permissionsRepo.record(db, level, native.getSdkInt(), now());
  const scope = resolveScope(level, await settingsRepo.get<ScanScope>(db, 'scanScope'));
  if (scope === 'SCOPE_REQUIRED' || scope === 'DENIED') throw new ScanError(scope);

  const bucketIds = scope.mode === 'buckets' ? scope.bucketIds : null;
  const jobId = await scanJobsRepo.start(db, scope.mode, now());
  const counts: ScanCounts = { seen: 0, added: 0, updated: 0, missing: 0 };

  try {
    let afterId = 0;
    for (;;) {
      if (opts.signal?.aborted) {
        await scanJobsRepo.finish(db, jobId, 'cancelled', counts, now());
        logger.info('scan_cancelled', { ...counts });
        return { jobId, status: 'cancelled', ...counts };
      }
      const page = await native.queryMediaPage(afterId, bucketIds, pageSize);
      if (page.items.length > 0) {
        const r = await db.transaction((tx) => mediaRepo.upsertPage(tx, page.items, jobId, now()));
        counts.seen += page.items.length;
        counts.added += r.added;
        counts.updated += r.updated;
        opts.onProgress?.(counts.seen);
      }
      if (page.lastId === null) break;
      afterId = page.lastId;
    }

    const mountedVolumes = await native.getMountedVolumes();
    counts.missing = await db.transaction((tx) =>
      mediaRepo.markUnseen(tx, {
        scanJobId: jobId,
        status: level === 'full' ? 'missing' : 'revoked',
        mountedVolumes,
        bucketIds,
      })
    );
    await scanJobsRepo.finish(db, jobId, 'completed', counts, now());
    logger.info('scan_completed', { ...counts });
    return { jobId, status: 'completed', ...counts };
  } catch (e) {
    const errorCode = typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'UNKNOWN';
    await scanJobsRepo.finish(db, jobId, 'failed', counts, now(), errorCode);
    logger.error('scan_failed', { ...counts });
    throw e;
  }
}

/** Saves the user's scope choice. Narrowing to albums drops other albums' rows from the index (never media). */
export async function applyScopeChange(db: SqlDriver, next: ScanScope, now: number): Promise<void> {
  if (scanInFlight) throw new ScanError('ALREADY_RUNNING');
  await db.transaction(async (tx) => {
    await settingsRepo.set(tx, 'scanScope', next, now);
    if (next.mode === 'buckets') await mediaRepo.removeNotInBuckets(tx, next.bucketIds);
  });
}
