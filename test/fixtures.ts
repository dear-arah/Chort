import type { MediaRecord } from '../src/db/types';

export function record(id: number, overrides: Partial<MediaRecord> = {}): MediaRecord {
  return {
    mediaStoreId: id,
    volume: 'external_primary',
    uri: `content://media/external_primary/images/media/${id}`,
    mediaType: 'image',
    mimeType: 'image/png',
    displayName: `img_${id}.png`,
    sizeBytes: 1000 + id,
    width: 100,
    height: 200,
    durationMs: null,
    dateTakenMs: 1_700_000_000_000 + id,
    dateModifiedMs: 1_700_000_000_000 + id,
    bucketId: 'b1',
    bucketName: 'Screenshots',
    ...overrides,
  };
}
