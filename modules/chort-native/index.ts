import ChortNative from './src/ChortNativeModule';

export * from './src/ChortNative.types';

/** Returns the unwrapped 64-char hex DB key. Rejects with `code` = one of ChortErrors. */
export const getDatabaseKey = (databaseExists: boolean) => ChortNative.getDatabaseKey(databaseExists);
export const resetDatabaseKey = () => ChortNative.resetDatabaseKey();
export const getKeyBacking = () => ChortNative.getKeyBacking();
export const databaseExists = () => ChortNative.databaseExists();

export const getSdkInt = () => ChortNative.getSdkInt();
export const getAccessLevel = () => ChortNative.getAccessLevel();
/** Read-only MediaStore page of images and videos with _ID > afterId. lastId is null on the final page. */
export const queryMediaPage = (afterId: number, bucketIds: string[] | null, limit: number) =>
  ChortNative.queryMediaPage(afterId, bucketIds, limit);
export const listBuckets = () => ChortNative.listBuckets();
export const getMountedVolumes = () => ChortNative.getMountedVolumes();

/** Diagnostics only: inspect Chort's own database files (never media). */
export const readDbHeaderHex = () => ChortNative.readDbHeaderHex();
export const dbFilesContain = (marker: string) => ChortNative.dbFilesContain(marker);
