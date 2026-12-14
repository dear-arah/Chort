import type { SqlDriver } from '../driver';
import type { AccessLevel } from '../types';

export async function record(db: SqlDriver, level: AccessLevel, sdkInt: number, now: number): Promise<void> {
  await db.run('INSERT INTO permissions (access_level, sdk_int, checked_at) VALUES (?, ?, ?)', [level, sdkInt, now]);
}

export async function latest(db: SqlDriver): Promise<{ level: AccessLevel; checkedAt: number } | null> {
  const r = await db.get<{ access_level: AccessLevel; checked_at: number }>(
    'SELECT access_level, checked_at FROM permissions ORDER BY checked_at DESC, id DESC LIMIT 1'
  );
  return r ? { level: r.access_level, checkedAt: r.checked_at } : null;
}
