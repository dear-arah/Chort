package app.chort.nativemodule

import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val DATABASE_NAME = "chort.db"

class ChortNativeModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun vault() = KeyVault(context)

  private inline fun <T> media(block: () -> T): T = try {
    block()
  } catch (e: MediaStoreUnavailableException) {
    throw CodedException("MEDIASTORE_UNAVAILABLE", "MEDIASTORE_UNAVAILABLE", null)
  }

  private fun dbFile() = java.io.File(java.io.File(context.filesDir, "SQLite"), DATABASE_NAME)

  private fun contains(haystack: ByteArray, needle: ByteArray): Boolean {
    outer@ for (i in 0..haystack.size - needle.size) {
      for (j in needle.indices) if (haystack[i + j] != needle[j]) continue@outer
      return true
    }
    return false
  }

  private inline fun <T> coded(block: () -> T): T = try {
    block()
  } catch (e: ChortKeyException) {
    throw CodedException(e.code, e.code, null)
  }

  override fun definition() = ModuleDefinition {
    Name("ChortNative")

    AsyncFunction("getDatabaseKey") { databaseExists: Boolean ->
      coded { vault().getOrCreateKeyHex(databaseExists) }
    }

    AsyncFunction("resetDatabaseKey") {
      coded { vault().reset() }
    }

    // expo-sqlite stores databases in <filesDir>/SQLite (see SQLiteModule.kt).
    AsyncFunction("databaseExists") {
      dbFile().exists()
    }

    // Diagnostics: read only Chort's own database files, never media.
    AsyncFunction("readDbHeaderHex") {
      val f = dbFile()
      if (!f.exists()) return@AsyncFunction ""
      f.inputStream().use { input ->
        val buf = ByteArray(16)
        val n = input.read(buf)
        buf.take(maxOf(n, 0)).joinToString("") { "%02x".format(it) }
      }
    }

    AsyncFunction("dbFilesContain") { marker: String ->
      val needle = marker.toByteArray(Charsets.US_ASCII)
      listOf(dbFile(), java.io.File(dbFile().path + "-wal")).any { it.exists() && contains(it.readBytes(), needle) }
    }

    AsyncFunction("getKeyBacking") {
      coded { vault().backing() }
    }

    Function("getSdkInt") { android.os.Build.VERSION.SDK_INT }

    AsyncFunction("getAccessLevel") { MediaAccess.level(context) }

    AsyncFunction("queryMediaPage") { afterId: Double, bucketIds: List<String>?, limit: Int ->
      media {
        val page = MediaScanner(context).queryPage(afterId.toLong(), bucketIds, limit)
        mapOf("items" to page.items, "lastId" to page.lastId?.toDouble())
      }
    }

    AsyncFunction("listBuckets") { media { MediaScanner(context).listBuckets() } }

    AsyncFunction("getMountedVolumes") { MediaScanner(context).mountedVolumes() }
  }
}
