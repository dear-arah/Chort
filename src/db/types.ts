export type MediaType = 'image' | 'video';
export type AccessStatus = 'accessible' | 'missing' | 'revoked';
export type AccessLevel = 'full' | 'partial' | 'denied';
export type ScanScope = { mode: 'partial' } | { mode: 'all' } | { mode: 'buckets'; bucketIds: string[] };
export type ScanJobStatus = 'running' | 'completed' | 'failed' | 'cancelled';

/** Metadata for one gallery item, as read (read-only) from MediaStore. */
export interface MediaRecord {
  mediaStoreId: number;
  volume: string;
  uri: string;
  mediaType: MediaType;
  mimeType: string | null;
  displayName: string | null;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  dateTakenMs: number | null;
  dateModifiedMs: number | null;
  bucketId: string | null;
  bucketName: string | null;
}

export interface MediaItem extends MediaRecord {
  id: number;
  accessStatus: AccessStatus;
  firstIndexedAt: number;
  lastSeenAt: number;
  lastScanJobId: number | null;
}

export interface ScanCounts {
  seen: number;
  added: number;
  updated: number;
  missing: number;
}
