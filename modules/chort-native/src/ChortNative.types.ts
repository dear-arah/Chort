import type { AccessLevel, MediaRecord } from '../../../src/db/types';

export type { AccessLevel };
export type KeyBacking = 'strongbox' | 'tee' | 'software';
export interface BucketInfo {
  bucketId: string;
  name: string;
  count: number;
}
export interface NativeMediaPage {
  items: MediaRecord[];
  lastId: number | null;
}
