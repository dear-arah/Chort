export type ChortDbErrorCode =
  | 'WRONG_KEY'
  | 'KEY_INVALIDATED'
  | 'KEY_BLOB_MISSING'
  | 'UNWRAP_FAILED'
  | 'KEYSTORE_UNAVAILABLE'
  | 'MIGRATION_FAILED'
  | 'OPEN_FAILED'
  | 'RESET_FAILED';

const NATIVE_KEY_CODES: ChortDbErrorCode[] = ['KEY_INVALIDATED', 'KEY_BLOB_MISSING', 'UNWRAP_FAILED', 'KEYSTORE_UNAVAILABLE'];

/** Errors carry a code only; messages never include paths, URIs or key material. */
export class ChortDbError extends Error {
  readonly code: ChortDbErrorCode;
  constructor(code: ChortDbErrorCode) {
    super(code);
    this.name = 'ChortDbError';
    this.code = code;
  }
}

export function fromNativeKeyError(e: unknown): ChortDbError {
  const code = (e as { code?: string } | null)?.code;
  return new ChortDbError(NATIVE_KEY_CODES.includes(code as ChortDbErrorCode) ? (code as ChortDbErrorCode) : 'KEYSTORE_UNAVAILABLE');
}
