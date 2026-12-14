import type { AccessLevel, ScanScope } from '../db/types';

/**
 * Decides what a scan covers. Full access ("Allow all" or Android 13 and lower)
 * never indexes anything until the user has chosen albums or "Everything".
 */
export function resolveScope(level: AccessLevel, saved: ScanScope | null): ScanScope | 'SCOPE_REQUIRED' | 'DENIED' {
  if (level === 'denied') return 'DENIED';
  if (level === 'partial') return { mode: 'partial' };
  if (saved && (saved.mode === 'all' || saved.mode === 'buckets')) return saved;
  return 'SCOPE_REQUIRED';
}
