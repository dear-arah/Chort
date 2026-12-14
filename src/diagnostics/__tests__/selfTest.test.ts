/** @jest-environment node */
import { createNodeDriver } from '../../../test/nodeSqliteDriver';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { selfTest, type SelfTestDeps } from '../selfTest';

const PLAIN_HEADER = '53514c69746520666f726d6174203300';

async function setup(overrides: Partial<SelfTestDeps> = {}) {
  const db = createNodeDriver();
  await db.exec('PRAGMA foreign_keys = ON');
  await migrate(db, migrations);
  const deps: SelfTestDeps = {
    readDbHeaderHex: async () => 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
    dbFilesContain: async () => false,
    opensWithRandomKey: async () => false,
    ...overrides,
  };
  return { db, deps };
}

const byName = (r: { name: string; pass: boolean }[]) => Object.fromEntries(r.map((x) => [x.name, x.pass]));

test('all checks pass on an encrypted, migrated database', async () => {
  const { db, deps } = await setup();
  expect(Object.values(byName(await selfTest(db, deps))).every(Boolean)).toBe(true);
});

test('plaintext SQLite header fails', async () => {
  const { db, deps } = await setup({ readDbHeaderHex: async () => PLAIN_HEADER });
  expect(byName(await selfTest(db, deps))['db header is not plaintext']).toBe(false);
});

test('marker visible in files fails and marker row is removed', async () => {
  let marker = '';
  const { db, deps } = await setup({
    dbFilesContain: async (m) => {
      marker = m;
      return true;
    },
  });
  expect(byName(await selfTest(db, deps))['marker not readable in db or wal files']).toBe(false);
  expect(marker).toMatch(/^CHORT_PROBE_[0-9a-f]{16}$/);
  expect((await db.get<{ n: number }>("SELECT count(*) AS n FROM app_settings WHERE key LIKE 'selftest%'"))!.n).toBe(0);
});

test('opening with a random key succeeding fails', async () => {
  const { db, deps } = await setup({ opensWithRandomKey: async () => true });
  expect(byName(await selfTest(db, deps))['wrong key cannot open']).toBe(false);
});

test('reports foreign keys and schema version', async () => {
  const { db, deps } = await setup();
  await db.exec('PRAGMA foreign_keys = OFF');
  const r = byName(await selfTest(db, deps));
  expect(r['foreign_keys on']).toBe(false);
  expect(r['user_version = 1']).toBe(true);
});
