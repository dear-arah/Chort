import type { SQLiteDatabase } from 'expo-sqlite';
import type { SqlDriver, SqlParam } from './driver';

/**
 * SqlDriver over one keyed expo-sqlite connection.
 *
 * expo-sqlite's withExclusiveTransactionAsync opens a *new* native connection,
 * which has not received `PRAGMA key` and cannot read the SQLCipher database.
 * So transactions run on this same keyed connection (BEGIN IMMEDIATE/COMMIT),
 * and every call is serialized through a queue so no other statement can
 * interleave with an open transaction.
 */
export function createExpoDriver(db: SQLiteDatabase): SqlDriver & { close(): Promise<void> } {
  let tail: Promise<unknown> = Promise.resolve();

  function enqueue<T>(op: () => Promise<T>): Promise<T> {
    const next = tail.then(op, op);
    tail = next.catch(() => {});
    return next;
  }

  // Direct access, used only by code already holding the queue.
  const direct = {
    exec: (sql: string) => db.execAsync(sql),
    async run(sql: string, params: SqlParam[] = []) {
      const r = await db.runAsync(sql, params);
      return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
    },
    all: <T>(sql: string, params: SqlParam[] = []) => db.getAllAsync<T>(sql, params),
    get: <T>(sql: string, params: SqlParam[] = []) => db.getFirstAsync<T>(sql, params),
  };

  const inTransaction: SqlDriver = {
    ...direct,
    transaction: () => Promise.reject(new Error('nested transactions are not supported')),
  };

  return {
    /** Closes after every queued operation (including an open transaction) has finished. */
    close: () => enqueue(() => db.closeAsync()),
    exec: (sql) => enqueue(() => direct.exec(sql)),
    run: (sql, params) => enqueue(() => direct.run(sql, params)),
    all: <T>(sql: string, params?: SqlParam[]) => enqueue(() => direct.all<T>(sql, params)),
    get: <T>(sql: string, params?: SqlParam[]) => enqueue(() => direct.get<T>(sql, params)),
    transaction: <T>(fn: (tx: SqlDriver) => Promise<T>) =>
      enqueue(async () => {
        await db.execAsync('BEGIN IMMEDIATE');
        try {
          const result = await fn(inTransaction);
          await db.execAsync('COMMIT');
          return result;
        } catch (e) {
          await db.execAsync('ROLLBACK').catch(() => {});
          throw e;
        }
      }),
  };
}
