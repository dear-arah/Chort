import type { SQLiteDatabase } from 'expo-sqlite';
import { createExpoDriver } from '../expoDriver';

// A fake keyed connection that records every statement in order.
function fakeDb() {
  const log: string[] = [];
  let release: (() => void) | null = null;
  const db = {
    execAsync: jest.fn(async (sql: string) => {
      log.push(sql);
    }),
    runAsync: jest.fn(async (sql: string) => {
      log.push(sql);
      if (sql === 'SLOW') await new Promise<void>((r) => (release = r));
      return { changes: 1, lastInsertRowId: 1 };
    }),
    getAllAsync: jest.fn(async (sql: string) => {
      log.push(sql);
      return [];
    }),
    getFirstAsync: jest.fn(async (sql: string) => {
      log.push(sql);
      return null;
    }),
    withExclusiveTransactionAsync: jest.fn(),
  };
  return { db: db as unknown as SQLiteDatabase, raw: db, log, release: () => release?.() };
}

test('transactions run on the same (keyed) connection, never a new one', async () => {
  const { db, raw, log } = fakeDb();
  const driver = createExpoDriver(db);
  await driver.transaction(async (tx) => {
    await tx.run('INSERT 1');
  });
  expect(raw.withExclusiveTransactionAsync).not.toHaveBeenCalled();
  expect(log).toEqual(['BEGIN IMMEDIATE', 'INSERT 1', 'COMMIT']);
});

test('a failing transaction rolls back and rethrows', async () => {
  const { db, log } = fakeDb();
  const driver = createExpoDriver(db);
  await expect(
    driver.transaction(async (tx) => {
      await tx.run('INSERT 1');
      throw new Error('boom');
    })
  ).rejects.toThrow('boom');
  expect(log).toEqual(['BEGIN IMMEDIATE', 'INSERT 1', 'ROLLBACK']);
});

test('queries outside a transaction wait until it commits', async () => {
  const { db, log, release } = fakeDb();
  const driver = createExpoDriver(db);
  const tx = driver.transaction(async (t) => {
    await t.run('SLOW');
    await t.run('INSERT 2');
  });
  await new Promise((r) => setTimeout(r, 0));
  const outside = driver.run('OUTSIDE');
  await new Promise((r) => setTimeout(r, 0));
  release();
  await Promise.all([tx, outside]);
  expect(log).toEqual(['BEGIN IMMEDIATE', 'SLOW', 'INSERT 2', 'COMMIT', 'OUTSIDE']);
});

test('returns the transaction result', async () => {
  const { db } = fakeDb();
  await expect(createExpoDriver(db).transaction(async () => 42)).resolves.toBe(42);
});

test('close waits for an in-flight transaction to finish', async () => {
  const { db, log, release } = fakeDb();
  const closeAsync = jest.fn(async () => void log.push('CLOSE'));
  (db as unknown as { closeAsync: typeof closeAsync }).closeAsync = closeAsync;
  const driver = createExpoDriver(db);
  const tx = driver.transaction(async (t) => {
    await t.run('SLOW');
  });
  await new Promise((r) => setTimeout(r, 0));
  const closed = driver.close();
  await new Promise((r) => setTimeout(r, 0));
  expect(closeAsync).not.toHaveBeenCalled();
  release();
  await Promise.all([tx, closed]);
  expect(log).toEqual(['BEGIN IMMEDIATE', 'SLOW', 'COMMIT', 'CLOSE']);
});
