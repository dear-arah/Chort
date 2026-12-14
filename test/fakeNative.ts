import type { AccessLevel, MediaRecord } from '../src/db/types';
import type { ScanNative } from '../src/media/scan';
import { record } from './fixtures';

export function fakeNative(opts: { level?: AccessLevel; items?: MediaRecord[]; volumes?: string[] } = {}) {
  const state = {
    level: opts.level ?? 'full',
    items: opts.items ?? [record(1), record(2)],
    volumes: opts.volumes ?? ['external_primary'],
    calls: 0,
    failOnCall: 0,
  };
  const native: ScanNative = {
    getAccessLevel: async () => state.level,
    getSdkInt: () => 34,
    getMountedVolumes: async () => state.volumes,
    queryMediaPage: async (afterId, bucketIds, limit) => {
      state.calls++;
      if (state.failOnCall && state.calls === state.failOnCall) {
        throw Object.assign(new Error('native'), { code: 'QUERY_FAILED' });
      }
      const page = state.items
        .filter((i) => i.mediaStoreId > afterId && (!bucketIds || bucketIds.includes(i.bucketId ?? '')))
        .sort((a, b) => a.mediaStoreId - b.mediaStoreId)
        .slice(0, limit);
      return { items: page, lastId: page.length < limit ? null : page[page.length - 1].mediaStoreId };
    },
  };
  return { native, state };
}

export const many = (n: number) => Array.from({ length: n }, (_, i) => record(i + 1));
