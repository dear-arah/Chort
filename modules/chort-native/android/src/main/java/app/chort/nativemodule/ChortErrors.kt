package app.chort.nativemodule

/** Error codes shared with TypeScript (src/db/errors.ts). Messages never contain paths or key material. */
object ChortErrors {
  const val KEY_INVALIDATED = "KEY_INVALIDATED"
  const val KEY_BLOB_MISSING = "KEY_BLOB_MISSING"
  const val UNWRAP_FAILED = "UNWRAP_FAILED"
  const val KEYSTORE_UNAVAILABLE = "KEYSTORE_UNAVAILABLE"
}

class ChortKeyException(val code: String) : Exception(code)
