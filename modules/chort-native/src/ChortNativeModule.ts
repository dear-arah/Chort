import { NativeModule, requireNativeModule } from 'expo';
import type { AccessLevel, BucketInfo, KeyBacking, NativeMediaPage } from './ChortNative.types';

declare class ChortNativeModule extends NativeModule<{}> {
  getDatabaseKey(databaseExists: boolean): Promise<string>;
  resetDatabaseKey(): Promise<void>;
  getKeyBacking(): Promise<KeyBacking>;
  databaseExists(): Promise<boolean>;
  getSdkInt(): number;
  getAccessLevel(): Promise<AccessLevel>;
  queryMediaPage(afterId: number, bucketIds: string[] | null, limit: number): Promise<NativeMediaPage>;
  listBuckets(): Promise<BucketInfo[]>;
  getMountedVolumes(): Promise<string[]>;
  readDbHeaderHex(): Promise<string>;
  dbFilesContain(marker: string): Promise<boolean>;
}

export default requireNativeModule<ChortNativeModule>('ChortNative');
