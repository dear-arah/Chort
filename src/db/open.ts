import type { SqlDriver } from './driver';
import { ChortDbError, fromNativeKeyError } from './errors';
import { migrate } from './migrate';
import { migrations } from './migrations';

export const DATABASE_NAME = 'chort.db';

export interface ChortDatabase {
  db: SqlDriver;
  close(): Promise<void>;
}

export interface OpenDeps {
  dbExists: () => Promise<boolean>;
  getKey: (databaseExists: boolean) => Promise<string>;
  openRaw: () => Promise<ChortDatabase>;
}

function defaultDeps(): OpenDeps {
  // Required lazily so this module can be unit-tested without native code.
  const native = require('../../modules/chort-native') as typeof import('../../modules/chort-native');
  const sqlite = require('expo-sqlite') as typeof import('expo-sqlite');
  const { createExpoDriver } = require('./expoDriver') as typeof import('./expoDriver');
  return {
    dbExists: () => native.databaseExists(),
    getKey: (exists) => native.getDatabaseKey(exists),
    openRaw: async () => {
      const raw = await sqlite.openDatabaseAsync(DATABASE_NAME);
      const driver = createExpoDriver(raw);
      return { db: driver, close: () => driver.close() };
    },
  };
}

/**
 * Opens the SQLCipher database: fetch the Keystore-unwrapped key, apply it as a
 * raw key, prove it decrypts, then configure and migrate. The key is used once
 * and not retained.
 */
export async function openChortDatabase(deps: OpenDeps = defaultDeps()): Promise<ChortDatabase> {
  const exists = await deps.dbExists();
  let key: string;
  try {
    key = await deps.getKey(exists);
  } catch (e) {
    throw fromNativeKeyError(e);
  }
  if (!/^[0-9a-f]{64}$/.test(key)) throw new ChortDbError('KEYSTORE_UNAVAILABLE');

  let handle: ChortDatabase;
  try {
    handle = await deps.openRaw();
  } catch {
    throw new ChortDbError('OPEN_FAILED');
  }
  const { db } = handle;

  try {
    await db.exec(`PRAGMA key = "x'${key}'"`);
    key = '';
    await db.get('SELECT count(*) AS n FROM sqlite_master');
  } catch {
    await handle.close().catch(() => {});
    throw new ChortDbError('WRONG_KEY');
  }

  try {
    await db.exec('PRAGMA foreign_keys = ON');
    await db.exec('PRAGMA journal_mode = WAL');
    await migrate(db, migrations);
    await db.run(
      "UPDATE scan_jobs SET status = 'failed', error_code = 'INTERRUPTED', finished_at = ? WHERE status = 'running'",
      [Date.now()]
    );
  } catch (e) {
    await handle.close().catch(() => {});
    throw e instanceof ChortDbError ? e : new ChortDbError('OPEN_FAILED');
  }
  return handle;
}

export interface ResetDeps {
  close: () => Promise<void>;
  deleteDatabase: (name: string) => Promise<void>;
  databaseExists: () => Promise<boolean>;
  resetKey: () => Promise<void>;
}

/**
 * "Reset Chort index": deletes Chort's own encrypted database (and its WAL/SHM
 * files) and its wrapped key. Never touches photos or videos.
 */
export async function resetChortDatabase(deps: ResetDeps): Promise<void> {
  await deps.close().catch(() => {});
  try {
    await deps.deleteDatabase(DATABASE_NAME);
  } catch {
    // Fine only if the file is already gone. Otherwise keep the key, so the
    // existing database is not left behind without one.
    if (await deps.databaseExists()) throw new ChortDbError('RESET_FAILED');
  }
  await deps.resetKey();
}

export function defaultResetDeps(close: () => Promise<void>): ResetDeps {
  const native = require('../../modules/chort-native') as typeof import('../../modules/chort-native');
  const sqlite = require('expo-sqlite') as typeof import('expo-sqlite');
  return {
    close,
    deleteDatabase: (name) => sqlite.deleteDatabaseAsync(name),
    databaseExists: () => native.databaseExists(),
    resetKey: () => native.resetDatabaseKey(),
  };
}
