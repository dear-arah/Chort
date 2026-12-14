/** @jest-environment node */
import { createNodeDriver } from '../../../test/nodeSqliteDriver';
import { record } from '../../../test/fixtures';
import { fakeNative, many } from '../../../test/fakeNative';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import * as mediaRepo from '../../db/repositories/mediaRepo';
import * as settingsRepo from '../../db/repositories/settingsRepo';
import { applyScopeChange, runScan, ScanError } from '../scan';
import { resolveScope } from '../scope';

async function freshDb(scope: unknown = { mode: 'all' }) {
  const db = createNodeDriver();
  await db.exec('PRAGMA foreign_keys = ON');
  await migrate(db, migrations);
  if (scope) await settingsRepo.set(db, 'scanScope', scope, 0);
  return db;
}

const statuses = async (db: Awaited<ReturnType<typeof freshDb>>) =>
  Object.fromEntries((await mediaRepo.list(db, { limit: 10_000, offset: 0 })).map((i) => [i.mediaStoreId, i.accessStatus]));

const jobCount = async (db: Awaited<ReturnType<typeof freshDb>>) =>
  (await db.get<{ n: number }>('SELECT count(*) AS n FROM scan_jobs'))!.n;

describe('resolveScope', () => {
  test('partial access always scans the selection', () => expect(resolveScope('partial', { mode: 'all' })).toEqual({ mode: 'partial' }));
  test('denied', () => expect(resolveScope('denied', null)).toBe('DENIED'));
  test('full without saved scope needs a choice', () => expect(resolveScope('full', null)).toBe('SCOPE_REQUIRED'));
  test('full ignores a stale partial scope', () => expect(resolveScope('full', { mode: 'partial' })).toBe('SCOPE_REQUIRED'));
  test('full uses saved buckets', () =>
    expect(resolveScope('full', { mode: 'buckets', bucketIds: ['b1'] })).toEqual({ mode: 'buckets', bucketIds: ['b1'] }));
});

test('scans 2,345 items across 5 pages exactly once', async () => {
  const db = await freshDb();
  const { native, state } = fakeNative({ items: many(2345) });
  const result = await runScan(db, native, { pageSize: 500 });
  expect(result).toMatchObject({ status: 'completed', seen: 2345, added: 2345, updated: 0, missing: 0 });
  expect(state.calls).toBe(5);
  await expect(mediaRepo.count(db)).resolves.toMatchObject({ total: 2345 });
});

test('records the access level checked', async () => {
  const db = await freshDb();
  await runScan(db, fakeNative({ level: 'full' }).native);
  expect((await db.get<{ access_level: string; sdk_int: number }>('SELECT access_level, sdk_int FROM permissions'))).toEqual({
    access_level: 'full',
    sdk_int: 34,
  });
});

test('full access without saved scope throws SCOPE_REQUIRED and creates no job', async () => {
  const db = await freshDb(null);
  const err = await runScan(db, fakeNative().native).catch((e) => e);
  expect(err).toBeInstanceOf(ScanError);
  expect(err.code).toBe('SCOPE_REQUIRED');
  expect(await jobCount(db)).toBe(0);
  await expect(mediaRepo.count(db)).resolves.toMatchObject({ total: 0 });
});

test('denied throws DENIED', async () => {
  const db = await freshDb();
  const err = await runScan(db, fakeNative({ level: 'denied' }).native).catch((e) => e);
  expect(err.code).toBe('DENIED');
  expect(await jobCount(db)).toBe(0);
});

test('partial access marks unexposed items revoked', async () => {
  const db = await freshDb();
  const { native, state } = fakeNative({ items: [record(1), record(2), record(3)] });
  await runScan(db, native);
  state.level = 'partial';
  state.items = [record(2)];
  const result = await runScan(db, native);
  expect(result.missing).toBe(2);
  expect(await statuses(db)).toEqual({ 1: 'revoked', 2: 'accessible', 3: 'revoked' });
});

test('full access marks deleted items missing', async () => {
  const db = await freshDb();
  const { native, state } = fakeNative({ items: [record(1), record(2)] });
  await runScan(db, native);
  state.items = [record(1)];
  await runScan(db, native);
  expect(await statuses(db)).toEqual({ 1: 'accessible', 2: 'missing' });
});

test('items on unmounted volume keep status', async () => {
  const db = await freshDb();
  const sd = record(9, { volume: 'sdcard1', uri: 'content://media/sdcard1/images/media/9' });
  const { native, state } = fakeNative({ items: [record(1), sd], volumes: ['external_primary', 'sdcard1'] });
  await runScan(db, native);
  state.items = [record(1)];
  state.volumes = ['external_primary'];
  await runScan(db, native);
  expect(await statuses(db)).toEqual({ 1: 'accessible', 9: 'accessible' });
});

test('reappearing item becomes accessible', async () => {
  const db = await freshDb();
  const { native, state } = fakeNative({ items: [record(1)] });
  await runScan(db, native);
  state.items = [];
  await runScan(db, native);
  state.items = [record(1)];
  await runScan(db, native);
  expect(await statuses(db)).toEqual({ 1: 'accessible' });
});

test('cancelled scan does not reconcile', async () => {
  const db = await freshDb();
  const { native, state } = fakeNative({ items: many(10) });
  await runScan(db, native, { pageSize: 2 });
  const controller = new AbortController();
  state.items = many(10).slice(0, 4);
  const result = await runScan(db, native, {
    pageSize: 2,
    signal: controller.signal,
    onProgress: (seen) => {
      if (seen >= 4) controller.abort();
    },
  });
  expect(result.status).toBe('cancelled');
  expect(Object.values(await statuses(db)).every((s) => s === 'accessible')).toBe(true);
  expect((await db.get<{ status: string }>('SELECT status FROM scan_jobs WHERE id = ?', [result.jobId]))!.status).toBe('cancelled');
});

test('native error mid-scan finishes job failed with code and keeps prior rows', async () => {
  const db = await freshDb();
  const { native, state } = fakeNative({ items: many(6) });
  state.failOnCall = 2;
  const err = await runScan(db, native, { pageSize: 2 }).catch((e) => e);
  expect(err.code).toBe('QUERY_FAILED');
  const job = await db.get<{ status: string; error_code: string; items_seen: number }>('SELECT status, error_code, items_seen FROM scan_jobs');
  expect(job).toEqual({ status: 'failed', error_code: 'QUERY_FAILED', items_seen: 2 });
  await expect(mediaRepo.count(db)).resolves.toMatchObject({ total: 2, accessible: 2 });
});

test('buckets scope only scans and reconciles chosen buckets', async () => {
  const db = await freshDb({ mode: 'buckets', bucketIds: ['b1'] });
  const { native, state } = fakeNative({ items: [record(1), record(2, { bucketId: 'b2' })] });
  await runScan(db, native);
  expect(await statuses(db)).toEqual({ 1: 'accessible' });
  state.items = [];
  await runScan(db, native);
  expect(await statuses(db)).toEqual({ 1: 'missing' });
});

test('applyScopeChange to buckets removes other buckets rows', async () => {
  const db = await freshDb();
  await runScan(db, fakeNative({ items: [record(1), record(2, { bucketId: 'b2' })] }).native);
  await applyScopeChange(db, { mode: 'buckets', bucketIds: ['b2'] }, 5);
  expect(await statuses(db)).toEqual({ 2: 'accessible' });
  await expect(settingsRepo.get(db, 'scanScope')).resolves.toEqual({ mode: 'buckets', bucketIds: ['b2'] });
});

test('a second scan while one is running is refused and does not mark anything', async () => {
  const db = await freshDb();
  const { native } = fakeNative({ items: many(6) });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const slow = { ...native, queryMediaPage: async (...a: Parameters<typeof native.queryMediaPage>) => { await gate; return native.queryMediaPage(...a); } };
  const first = runScan(db, slow, { pageSize: 2 });
  const err = await runScan(db, native, { pageSize: 2 }).catch((e) => e);
  expect(err).toBeInstanceOf(ScanError);
  expect(err.code).toBe('ALREADY_RUNNING');
  release();
  await expect(first).resolves.toMatchObject({ status: 'completed', seen: 6 });
  expect(Object.values(await statuses(db)).every((s) => s === 'accessible')).toBe(true);
});

test('a scan can run again after the previous one failed', async () => {
  const db = await freshDb();
  const { native, state } = fakeNative({ items: many(2) });
  state.failOnCall = 1;
  await runScan(db, native).catch(() => {});
  state.failOnCall = 0;
  await expect(runScan(db, native)).resolves.toMatchObject({ status: 'completed' });
});

test('MediaStore unavailable on the first page marks nothing missing', async () => {
  const db = await freshDb();
  const { native, state } = fakeNative({ items: many(3) });
  await runScan(db, native);
  state.calls = 0;
  state.failOnCall = 1;
  const err = await runScan(db, native).catch((e) => e);
  expect(err.code).toBe('QUERY_FAILED');
  expect(Object.values(await statuses(db)).every((s) => s === 'accessible')).toBe(true);
});
