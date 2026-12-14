// Minimal database interface shared by the app (expo-sqlite + SQLCipher)
// and the Jest tests (node:sqlite). Repositories depend only on this.
export type SqlParam = string | number | null;

export interface RunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface SqlDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<RunResult>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  get<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  /** Runs fn inside one exclusive transaction: all of it commits, or none of it does. */
  transaction<T>(fn: (tx: SqlDriver) => Promise<T>): Promise<T>;
}
