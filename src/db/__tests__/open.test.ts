/** @jest-environment node */
import { createNodeDriver } from '../../../test/nodeSqliteDriver';
import { openChortDatabase } from '../open';
import type { SqlDriver } from '../driver';

const KEY = 'ab'.repeat(32);

function recordingDriver(overrides: Partial<SqlDriver> = {}) {
  const base = createNodeDriver();
  const execs: string[] = [];
  const driver: SqlDriver = {
    ...base,
    exec: async (sql) => {
      execs.push(sql);
      return base.exec(sql);
    },
    ...overrides,
  };
  return { driver, execs, base, close: jest.fn(async () => {}) };
}

function deps(r: ReturnType<typeof recordingDriver>, extra: Record<string, unknown> = {}) {
  return {
    dbExists: async () => true,
    getKey: async () => KEY,
    openRaw: async () => ({ db: r.driver, close: r.close }),
    ...extra,
  };
}

test('passes raw-key pragma with 64 hex first', async () => {
  const r = recordingDriver();
  await openChortDatabase(deps(r));
  expect(r.execs[0]).toMatch(/^PRAGMA key = "x'[0-9a-f]{64}'"$/);
});

test('enables foreign keys and migrates', async () => {
  const r = recordingDriver();
  const { db } = await openChortDatabase(deps(r));
  expect((await db.get<{ foreign_keys: number }>('PRAGMA foreign_keys'))!.foreign_keys).toBe(1);
  expect((await db.get<{ user_version: number }>('PRAGMA user_version'))!.user_version).toBe(1);
});

test('maps wrong key to WRONG_KEY and closes', async () => {
  const r = recordingDriver({
    get: async () => {
      throw new Error('file is not a database');
    },
  });
  const err = await openChortDatabase(deps(r)).catch((e) => e);
  expect(err.code).toBe('WRONG_KEY');
  expect(r.close).toHaveBeenCalled();
});

test('maps native KEY_BLOB_MISSING', async () => {
  const r = recordingDriver();
  const getKey = async () => {
    throw Object.assign(new Error('native'), { code: 'KEY_BLOB_MISSING' });
  };
  const err = await openChortDatabase(deps(r, { getKey })).catch((e) => e);
  expect(err.code).toBe('KEY_BLOB_MISSING');
});

test('passes db existence to the key vault', async () => {
  const r = recordingDriver();
  const getKey = jest.fn(async () => KEY);
  await openChortDatabase(deps(r, { getKey, dbExists: async () => false }));
  expect(getKey).toHaveBeenCalledWith(false);
});

test('marks stale running jobs failed', async () => {
  const r = recordingDriver();
  const first = await openChortDatabase(deps(r));
  await first.db.run("INSERT INTO scan_jobs (scope, status, started_at) VALUES ('all', 'running', 1)");
  await openChortDatabase(deps(r));
  const job = await r.base.get<{ status: string; error_code: string }>('SELECT status, error_code FROM scan_jobs');
  expect(job).toEqual({ status: 'failed', error_code: 'INTERRUPTED' });
});

test('resetChortDatabase closes, deletes db and key, never anything else', async () => {
  const { resetChortDatabase } = require('../open');
  const calls: string[] = [];
  await resetChortDatabase({
    close: async () => void calls.push('close'),
    deleteDatabase: async (name: string) => void calls.push(`delete:${name}`),
    databaseExists: async () => false,
    resetKey: async () => void calls.push('resetKey'),
  });
  expect(calls).toEqual(['close', 'delete:chort.db', 'resetKey']);
});

test('resetChortDatabase still resets the key when the db file is already gone', async () => {
  const { resetChortDatabase } = require('../open');
  const resetKey = jest.fn(async () => {});
  await resetChortDatabase({
    close: async () => {},
    deleteDatabase: async () => {
      throw new Error('not found');
    },
    databaseExists: async () => false,
    resetKey,
  });
  expect(resetKey).toHaveBeenCalled();
});

test('reset keeps the key when the database file could not be deleted', async () => {
  const { resetChortDatabase } = require('../open');
  const resetKey = jest.fn(async () => {});
  const err = await resetChortDatabase({
    close: async () => {},
    deleteDatabase: async () => {
      throw new Error('DeleteDatabaseException');
    },
    databaseExists: async () => true,
    resetKey,
  }).catch((e: unknown) => e);
  expect((err as { code: string }).code).toBe('RESET_FAILED');
  expect(resetKey).not.toHaveBeenCalled();
});
