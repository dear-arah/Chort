import type { SqlDriver } from '../driver';

export type SettingKey = 'scanScope';

export async function get<T>(db: SqlDriver, key: SettingKey): Promise<T | null> {
  const r = await db.get<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', [key]);
  return r ? (JSON.parse(r.value) as T) : null;
}

export async function set(db: SqlDriver, key: SettingKey, value: unknown, now: number): Promise<void> {
  await db.run(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), now]
  );
}
