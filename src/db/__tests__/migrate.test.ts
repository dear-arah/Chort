/** @jest-environment node */
import { createNodeDriver } from '../../../test/nodeSqliteDriver';
import { migrate, type Migration } from '../migrate';
import { migrations } from '../migrations';
import { ChortDbError } from '../errors';

const userVersion = async (db: ReturnType<typeof createNodeDriver>) =>
  (await db.get<{ user_version: number }>('PRAGMA user_version'))!.user_version;

const tables = async (db: ReturnType<typeof createNodeDriver>) =>
  (await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")).map((r) => r.name);

const insertMedia = (db: ReturnType<typeof createNodeDriver>, uri: string, type = 'image') =>
  db.run(
    `INSERT INTO media_items (media_store_id, uri, media_type, first_indexed_at, last_seen_at)
     VALUES (?, ?, ?, 1, 1)`,
    [Math.floor(Math.random() * 1e9), uri, type]
  );

test('fresh db migrates to version 1 with four tables', async () => {
  const db = createNodeDriver();
  await expect(migrate(db, migrations)).resolves.toBe(1);
  expect(await userVersion(db)).toBe(1);
  expect(await tables(db)).toEqual(expect.arrayContaining(['app_settings', 'media_items', 'permissions', 'scan_jobs']));
});

test('is idempotent', async () => {
  const db = createNodeDriver();
  await migrate(db, migrations);
  await expect(migrate(db, migrations)).resolves.toBe(1);
});

test('failing migration rolls back', async () => {
  const db = createNodeDriver();
  await migrate(db, migrations);
  const broken: Migration = {
    version: 2,
    async up(tx) {
      await tx.exec('CREATE TABLE half_done (x INTEGER)');
      throw new Error('boom');
    },
  };
  const err = await migrate(db, [...migrations, broken]).catch((e) => e);
  expect(err).toBeInstanceOf(ChortDbError);
  expect(err.code).toBe('MIGRATION_FAILED');
  expect(await userVersion(db)).toBe(1);
  expect(await tables(db)).not.toContain('half_done');
});

test('preserves data across migration', async () => {
  const db = createNodeDriver();
  await migrate(db, migrations);
  await insertMedia(db, 'content://media/external/images/media/1');
  const v2: Migration = { version: 2, up: (tx) => tx.exec('ALTER TABLE media_items ADD COLUMN x INTEGER') };
  await expect(migrate(db, [...migrations, v2])).resolves.toBe(2);
  const row = await db.get<{ uri: string }>('SELECT uri FROM media_items');
  expect(row?.uri).toBe('content://media/external/images/media/1');
});

test('constraints enforced', async () => {
  const db = createNodeDriver();
  await migrate(db, migrations);
  await expect(insertMedia(db, 'content://a', 'audio')).rejects.toThrow();
  await insertMedia(db, 'content://b');
  await expect(insertMedia(db, 'content://b')).rejects.toThrow();
});
