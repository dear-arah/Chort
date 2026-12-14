package app.chort.nativemodule

import android.content.ContentResolver
import android.content.Context
import android.database.Cursor
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.storage.StorageManager
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns

data class ScanPage(val items: List<Map<String, Any?>>, val lastId: Long?)

/** MediaStore returned no cursor. Must fail the scan, never read as "no items". */
class MediaStoreUnavailableException : Exception("MEDIASTORE_UNAVAILABLE")

/**
 * Read-only MediaStore access. Pages by _ID (keyset), so thousands of items
 * stream in constant memory. Never opens files and never writes.
 */
class MediaScanner(private val context: Context) {
  private val sdk = Build.VERSION.SDK_INT
  private val collection = MediaStore.Files.getContentUri("external")

  private val baseSelection =
    "${FileColumns.MEDIA_TYPE} IN (${FileColumns.MEDIA_TYPE_IMAGE}, ${FileColumns.MEDIA_TYPE_VIDEO})"

  private val projection: Array<String> = buildList {
    add(FileColumns._ID); add(FileColumns.MEDIA_TYPE); add(FileColumns.DISPLAY_NAME)
    add(FileColumns.MIME_TYPE); add(FileColumns.SIZE); add(FileColumns.WIDTH); add(FileColumns.HEIGHT)
    add(FileColumns.DATE_ADDED); add(FileColumns.DATE_MODIFIED)
    add(DATE_TAKEN); add(DURATION); add(BUCKET_ID); add(BUCKET_DISPLAY_NAME)
    if (sdk >= 29) add(FileColumns.VOLUME_NAME) else add(DATA)
  }.toTypedArray()

  fun queryPage(afterId: Long, bucketIds: List<String>?, limit: Int): ScanPage {
    val args = mutableListOf(afterId.toString())
    var selection = "$baseSelection AND ${FileColumns._ID} > ?"
    if (bucketIds != null) {
      if (bucketIds.isEmpty()) return ScanPage(emptyList(), null)
      selection += " AND $BUCKET_ID IN (${bucketIds.joinToString(",") { "?" }})"
      args += bucketIds
    }
    val items = mutableListOf<Map<String, Any?>>()
    val cursor = query(selection, args.toTypedArray(), "${FileColumns._ID} ASC", limit)
      ?: throw MediaStoreUnavailableException()
    cursor.use { c ->
      while (c.moveToNext()) items += MediaRowMapper.map(readRow(c), sdk)
    }
    val lastId = if (items.size < limit) null else items.last()["mediaStoreId"] as Long
    return ScanPage(items, lastId)
  }

  fun listBuckets(): List<Map<String, Any>> {
    val counts = linkedMapOf<String, Pair<String, Int>>()
    val cursor = context.contentResolver.query(collection, arrayOf(BUCKET_ID, BUCKET_DISPLAY_NAME), baseSelection, null, null)
      ?: throw MediaStoreUnavailableException()
    cursor.use { c ->
      val idCol = c.getColumnIndexOrThrow(BUCKET_ID)
      val nameCol = c.getColumnIndexOrThrow(BUCKET_DISPLAY_NAME)
      while (c.moveToNext()) {
        val id = c.getString(idCol) ?: continue
        val name = c.getString(nameCol) ?: ""
        counts[id] = name to ((counts[id]?.second ?: 0) + 1)
      }
    }
    return counts.map { (id, v) -> mapOf("bucketId" to id, "name" to v.first, "count" to v.second) }
  }

  fun mountedVolumes(): List<String> {
    if (sdk >= 29) return MediaStore.getExternalVolumeNames(context).toList()
    val storage = context.getSystemService(StorageManager::class.java)
    val secondary = storage.storageVolumes
      .filter { !it.isPrimary && it.state == Environment.MEDIA_MOUNTED && it.uuid != null }
      .map { it.uuid!!.lowercase() }
    return listOf(MediaRowMapper.PRIMARY_VOLUME) + secondary
  }

  private fun query(selection: String, args: Array<String>, sort: String, limit: Int): Cursor? =
    if (sdk >= 30) {
      val bundle = Bundle().apply {
        putString(ContentResolver.QUERY_ARG_SQL_SELECTION, selection)
        putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, args)
        putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, sort)
        putInt(ContentResolver.QUERY_ARG_LIMIT, limit)
      }
      context.contentResolver.query(collection, projection, bundle, null)
    } else {
      context.contentResolver.query(collection, projection, selection, args, "$sort LIMIT $limit")
    }

  private fun readRow(c: Cursor): RowValues {
    fun long(col: String) = c.getColumnIndex(col).takeIf { it >= 0 && !c.isNull(it) }?.let { c.getLong(it) }
    fun int(col: String) = c.getColumnIndex(col).takeIf { it >= 0 && !c.isNull(it) }?.let { c.getInt(it) }
    fun str(col: String) = c.getColumnIndex(col).takeIf { it >= 0 && !c.isNull(it) }?.let { c.getString(it) }
    return RowValues(
      id = long(FileColumns._ID)!!,
      mediaType = int(FileColumns.MEDIA_TYPE) ?: 0,
      volumeName = if (sdk >= 29) str(FileColumns.VOLUME_NAME) else null,
      displayName = str(FileColumns.DISPLAY_NAME),
      mimeType = str(FileColumns.MIME_TYPE),
      size = long(FileColumns.SIZE),
      width = int(FileColumns.WIDTH),
      height = int(FileColumns.HEIGHT),
      durationMs = long(DURATION),
      dateTakenMs = long(DATE_TAKEN),
      dateAddedSec = long(FileColumns.DATE_ADDED),
      dateModifiedSec = long(FileColumns.DATE_MODIFIED),
      bucketId = str(BUCKET_ID),
      bucketName = str(BUCKET_DISPLAY_NAME),
      dataPath = if (sdk < 29) str(DATA) else null,
    )
  }

  private companion object {
    // MediaColumns constants that exist on all API levels as string columns.
    const val DATE_TAKEN = "datetaken"
    const val DURATION = "duration"
    const val BUCKET_ID = "bucket_id"
    const val BUCKET_DISPLAY_NAME = "bucket_display_name"
    const val DATA = "_data"
  }
}
