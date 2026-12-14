/** @jest-environment node */
import { createNodeDriver } from '../../../test/nodeSqliteDriver';
import { record } from '../../../test/fixtures';
import { migrate } from '../migrate';
import { migrations } from '../migrations';
import * as mediaRepo from '../repositories/mediaRepo';
import * as permissionsRepo from '../repositories/permissionsRepo';
import * as scanJobsRepo from '../repositories/scanJobsRepo';
import * as settingsRepo from '../repositories/settingsRepo';

async function freshDb() {
  const db = createNodeDriver();
  await db.exec('PRAGMA foreign_keys = ON');
  await migrate(db, migrations);
  return db;
}

async function indexed(db: Awaited<ReturnType<typeof freshDb>>, records = [record(1), record(2)]) {
  const job = await scanJobsRepo.start(db, 'all', 10);
  await db.transaction((tx) => mediaRepo.upsertPage(tx, records, job, 10));
  return job;
}

test('upsert adds then updates without duplicating', async () => {
  const db = await freshDb();
  const job = await scanJobsRepo.start(db, 'all', 10);
  await expect(db.transaction((tx) => mediaRepo.upsertPage(tx, [record(1), record(2)], job, 10))).resolves.toEqual({ added: 2, updated: 0 });
  await expect(
    db.transaction((tx) => mediaRepo.upsertPage(tx, [record(1, { sizeBytes: 5 }), record(3)], job, 20))
  ).resolves.toEqual({ added: 1, updated: 1 });
  const items = await mediaRepo.list(db, { limit: 10, offset: 0 });
  expect(items).toHaveLength(3);
  const one = items.find((i) => i.mediaStoreId === 1)!;
  expect(one.sizeBytes).toBe(5);
  expect(one.firstIndexedAt).toBe(10);
  expect(one.lastSeenAt).toBe(20);
});

test('list maps every metadata field', async () => {
  const db = await freshDb();
  const v = record(7, { mediaType: 'video', mimeType: 'video/mp4', durationMs: 3000, width: null, height: null });
  const job = await indexed(db, [v]);
  const [item] = await mediaRepo.list(db, { limit: 1, offset: 0 });
  expect(item).toEqual({ ...v, id: expect.any(Number), accessStatus: 'accessible', firstIndexedAt: 10, lastSeenAt: 10, lastScanJobId: job });
});

test('upsert restores accessible on reappearance', async () => {
  const db = await freshDb();
  await indexed(db);
  await db.run("UPDATE media_items SET access_status = 'missing'");
  await indexed(db, [record(1)]);
  const items = await mediaRepo.list(db, { limit: 10, offset: 0 });
  expect(items.find((i) => i.mediaStoreId === 1)!.accessStatus).toBe('accessible');
  expect(items.find((i) => i.mediaStoreId === 2)!.accessStatus).toBe('missing');
});

test('markUnseen respects mounted volumes and buckets', async () => {
  const db = await freshDb();
  await indexed(db, [
    record(1),
    record(2, { bucketId: 'b2' }),
    record(3, { volume: 'sdcard', uri: 'content://media/sdcard/images/media/3' }),
    record(4),
  ]);
  const job2 = await scanJobsRepo.start(db, 'buckets', 20);
  await db.transaction((tx) => mediaRepo.upsertPage(tx, [record(4)], job2, 20));
  const changed = await db.transaction((tx) =>
    mediaRepo.markUnseen(tx, { scanJobId: job2, status: 'missing', mountedVolumes: ['external_primary'], bucketIds: ['b1'] })
  );
  expect(changed).toBe(1);
  const byId = Object.fromEntries((await mediaRepo.list(db, { limit: 10, offset: 0 })).map((i) => [i.mediaStoreId, i.accessStatus]));
  expect(byId).toEqual({ 1: 'missing', 2: 'accessible', 3: 'accessible', 4: 'accessible' });
});

test('removeBuckets deletes only those buckets', async () => {
  const db = await freshDb();
  await indexed(db, [record(1), record(2, { bucketId: 'b2' }), record(3, { bucketId: 'b3' })]);
  await expect(db.transaction((tx) => mediaRepo.removeBuckets(tx, ['b2']))).resolves.toBe(1);
  await expect(db.transaction((tx) => mediaRepo.removeNotInBuckets(tx, ['b1']))).resolves.toBe(1);
  expect((await mediaRepo.list(db, { limit: 10, offset: 0 })).map((i) => i.mediaStoreId)).toEqual([1]);
});

test('count groups by access status', async () => {
  const db = await freshDb();
  await indexed(db, [record(1), record(2), record(3)]);
  await db.run("UPDATE media_items SET access_status = 'revoked' WHERE media_store_id = 3");
  await expect(mediaRepo.count(db)).resolves.toEqual({ total: 3, accessible: 2, missing: 0, revoked: 1 });
});

test('clearIndex empties media, jobs, permissions but keeps settings', async () => {
  const db = await freshDb();
  await indexed(db);
  await permissionsRepo.record(db, 'full', 34, 10);
  await settingsRepo.set(db, 'scanScope', { mode: 'all' }, 10);
  await mediaRepo.clearIndex(db);
  for (const t of ['media_items', 'scan_jobs', 'permissions']) {
    expect((await db.get<{ n: number }>(`SELECT count(*) AS n FROM ${t}`))!.n).toBe(0);
  }
  await expect(settingsRepo.get(db, 'scanScope')).resolves.toEqual({ mode: 'all' });
});

test('settings round-trip JSON', async () => {
  const db = await freshDb();
  await expect(settingsRepo.get(db, 'scanScope')).resolves.toBeNull();
  await settingsRepo.set(db, 'scanScope', { mode: 'buckets', bucketIds: ['a', 'b'] }, 1);
  await settingsRepo.set(db, 'scanScope', { mode: 'buckets', bucketIds: ['c'] }, 2);
  await expect(settingsRepo.get(db, 'scanScope')).resolves.toEqual({ mode: 'buckets', bucketIds: ['c'] });
});

test('permissions record and latest', async () => {
  const db = await freshDb();
  await expect(permissionsRepo.latest(db)).resolves.toBeNull();
  await permissionsRepo.record(db, 'partial', 34, 1);
  await permissionsRepo.record(db, 'full', 34, 2);
  await expect(permissionsRepo.latest(db)).resolves.toEqual({ level: 'full', checkedAt: 2 });
});

test('scan job finish stores counts and error code', async () => {
  const db = await freshDb();
  const id = await scanJobsRepo.start(db, 'partial', 5);
  await scanJobsRepo.finish(db, id, 'failed', { seen: 4, added: 3, updated: 1, missing: 2 }, 9, 'NATIVE_ERROR');
  await expect(db.get('SELECT * FROM scan_jobs WHERE id = ?', [id])).resolves.toEqual({
    id, scope: 'partial', status: 'failed', started_at: 5, finished_at: 9,
    items_seen: 4, items_added: 3, items_updated: 1, items_missing: 2, error_code: 'NATIVE_ERROR',
  });
});

test('upsertPage rolls back the whole page on a bad row', async () => {
  const db = await freshDb();
  const job = await scanJobsRepo.start(db, 'all', 1);
  const bad = record(2, { mediaType: 'audio' as never });
  await expect(db.transaction((tx) => mediaRepo.upsertPage(tx, [record(1), bad], job, 1))).rejects.toThrow();
  await expect(mediaRepo.count(db)).resolves.toMatchObject({ total: 0 });
});
