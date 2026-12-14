import type { SQLiteDatabase } from 'expo-sqlite';
import type { SqlDriver, SqlParam } from './driver';

export function createExpoDriver(db: SQLiteDatabase): SqlDriver {
  return {
    exec: (sql) => db.execAsync(sql),
    async run(sql, params: SqlParam[] = []) {
      const r = await db.runAsync(sql, params);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    all: <T>(sql: string, params: SqlParam[] = []) => db.getAllAsync<T>(sql, params),
    get: <T>(sql: string, params: SqlParam[] = []) => db.getFirstAsync<T>(sql, params),
    async transaction<T>(fn: (tx: SqlDriver) => Promise<T>) {
      let result!: T;
      await db.withExclusiveTransactionAsync(async (txn) => {
        result = await fn(createExpoDriver(txn));
      });
      return result;
    },
  };
}
