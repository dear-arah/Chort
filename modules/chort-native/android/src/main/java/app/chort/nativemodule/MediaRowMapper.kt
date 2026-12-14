package app.chort.nativemodule

/** One MediaStore row, already read from the cursor. Pure data so mapping is JVM-testable. */
data class RowValues(
  val id: Long,
  val mediaType: Int,
  val volumeName: String?,
  val displayName: String?,
  val mimeType: String?,
  val size: Long?,
  val width: Int?,
  val height: Int?,
  val durationMs: Long?,
  val dateTakenMs: Long?,
  val dateAddedSec: Long?,
  val dateModifiedSec: Long?,
  val bucketId: String?,
  val bucketName: String?,
) {
  companion object {
    // MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE / MEDIA_TYPE_VIDEO
    const val MEDIA_TYPE_IMAGE = 1
    const val MEDIA_TYPE_VIDEO = 3
  }
}

/** Maps a row to the record shape TypeScript expects (src/db/types.ts MediaRecord). */
object MediaRowMapper {
  const val PRIMARY_VOLUME = "external_primary"

  fun map(row: RowValues, sdkInt: Int): Map<String, Any?> {
    val isVideo = row.mediaType == RowValues.MEDIA_TYPE_VIDEO
    // Before API 29 there is no VOLUME_NAME and URIs use the "external" volume.
    val volume = if (sdkInt >= 29) row.volumeName ?: PRIMARY_VOLUME else PRIMARY_VOLUME
    val uriVolume = if (sdkInt >= 29) volume else "external"
    val collection = if (isVideo) "video" else "images"
    return mapOf(
      "mediaStoreId" to row.id,
      "volume" to volume,
      "uri" to "content://media/$uriVolume/$collection/media/${row.id}",
      "mediaType" to if (isVideo) "video" else "image",
      "mimeType" to row.mimeType,
      "displayName" to row.displayName,
      "sizeBytes" to row.size,
      "width" to row.width?.takeIf { it > 0 },
      "height" to row.height?.takeIf { it > 0 },
      "durationMs" to if (isVideo) row.durationMs else null,
      "dateTakenMs" to (row.dateTakenMs?.takeIf { it > 0 } ?: row.dateAddedSec?.let { it * 1000 }),
      "dateModifiedMs" to row.dateModifiedSec?.let { it * 1000 },
      "bucketId" to row.bucketId,
      "bucketName" to row.bucketName,
    )
  }
}
