import type { SqlDriver } from './driver';
import { ChortDbError } from './errors';

export interface Migration {
  version: number;
  up(tx: SqlDriver): Promise<void>;
}

/** Applies pending migrations in order; each one commits together with its user_version bump. */
export async function migrate(db: SqlDriver, migrations: Migration[]): Promise<number> {
  const current = (await db.get<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  let version = current;
  for (const m of [...migrations].sort((a, b) => a.version - b.version)) {
    if (m.version <= version) continue;
    try {
      await db.transaction(async (tx) => {
        await m.up(tx);
        await tx.exec(`PRAGMA user_version = ${Number(m.version)}`);
      });
    } catch {
      throw new ChortDbError('MIGRATION_FAILED');
    }
    version = m.version;
  }
  return version;
}
