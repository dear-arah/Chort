/// <reference types="node" />
// Test-only SqlDriver backed by Node's built-in SQLite (no extra dependency).
// Plain SQLite, not SQLCipher: encryption is verified on device, not here.
import { DatabaseSync } from 'node:sqlite';
import type { SqlDriver, SqlParam } from '../src/db/driver';

export function createNodeDriver(path = ':memory:'): SqlDriver & { raw: DatabaseSync } {
  const raw = new DatabaseSync(path);
  let depth = 0;
  const driver = {
    raw,
    async exec(sql: string) {
      raw.exec(sql);
    },
    async run(sql: string, params: SqlParam[] = []) {
      const r = raw.prepare(sql).run(...params);
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async all<T>(sql: string, params: SqlParam[] = []) {
      return raw.prepare(sql).all(...params).map((row) => ({ ...row })) as T[];
    },
    async get<T>(sql: string, params: SqlParam[] = []) {
      const row = raw.prepare(sql).get(...params);
      return (row ? { ...row } : null) as T | null;
    },
    async transaction<T>(fn: (tx: SqlDriver) => Promise<T>) {
      if (depth > 0) throw new Error('nested transactions are not supported');
      depth++;
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(driver);
        raw.exec('COMMIT');
        return result;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
  };
  return driver;
}
