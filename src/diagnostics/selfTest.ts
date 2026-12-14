import type { SqlDriver } from '../db/driver';

// "SQLite format 3\0": the first 16 bytes of every unencrypted SQLite file.
const PLAIN_SQLITE_HEADER = '53514c69746520666f726d6174203300';

export interface SelfTestDeps {
  readDbHeaderHex(): Promise<string>;
  /** True if the given ASCII marker appears anywhere in chort.db or chort.db-wal. */
  dbFilesContain(marker: string): Promise<boolean>;
  /** True if chort.db can be read with a freshly generated random key (it must not). */
  opensWithRandomKey(): Promise<boolean>;
}

export interface CheckResult {
  name: string;
  pass: boolean;
}

function randomHex(bytes: number) {
  return Array.from({ length: bytes }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
}

/** Development-only encryption checks. Reports names and booleans only. */
export async function selfTest(db: SqlDriver, deps: SelfTestDeps): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  const check = async (name: string, fn: () => Promise<boolean>) => {
    let pass = false;
    try {
      pass = await fn();
    } catch {
      pass = false;
    }
    results.push({ name, pass });
  };

  await check('db header is not plaintext', async () => (await deps.readDbHeaderHex()).toLowerCase() !== PLAIN_SQLITE_HEADER);

  await check('marker not readable in db or wal files', async () => {
    const marker = `CHORT_PROBE_${randomHex(8)}`;
    await db.run("INSERT INTO app_settings (key, value, updated_at) VALUES ('selftest_marker', ?, 0)", [JSON.stringify(marker)]);
    try {
      return !(await deps.dbFilesContain(marker));
    } finally {
      await db.run("DELETE FROM app_settings WHERE key = 'selftest_marker'");
    }
  });

  await check('wrong key cannot open', async () => !(await deps.opensWithRandomKey()));

  await check('foreign_keys on', async () => (await db.get<{ foreign_keys: number }>('PRAGMA foreign_keys'))?.foreign_keys === 1);

  await check('user_version = 1', async () => (await db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version === 1);

  return results;
}
