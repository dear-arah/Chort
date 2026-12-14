package app.chort.nativemodule

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MediaRowMapperTest {
  private val image = RowValues(
    id = 42, mediaType = RowValues.MEDIA_TYPE_IMAGE, volumeName = "external_primary",
    displayName = "Screenshot_1.png", mimeType = "image/png", size = 2048,
    width = 1080, height = 2400, durationMs = null,
    dateTakenMs = 1_700_000_000_123, dateAddedSec = 1_700_000_000, dateModifiedSec = 1_700_000_100,
    bucketId = "-1313584517", bucketName = "Screenshots",
    dataPath = "/storage/emulated/0/Pictures/Screenshots/Screenshot_1.png",
  )

  @Test
  fun imageRowMapsAllFields() {
    assertEquals(
      mapOf(
        "mediaStoreId" to 42L, "volume" to "external_primary",
        "uri" to "content://media/external_primary/images/media/42",
        "mediaType" to "image", "mimeType" to "image/png", "displayName" to "Screenshot_1.png",
        "sizeBytes" to 2048L, "width" to 1080, "height" to 2400, "durationMs" to null,
        "dateTakenMs" to 1_700_000_000_123L, "dateModifiedMs" to 1_700_000_100_000L,
        "bucketId" to "-1313584517", "bucketName" to "Screenshots",
      ),
      MediaRowMapper.map(image, sdkInt = 34),
    )
  }

  @Test
  fun videoRowIncludesDurationAndVideoUri() {
    val m = MediaRowMapper.map(image.copy(mediaType = RowValues.MEDIA_TYPE_VIDEO, durationMs = 3500), sdkInt = 34)
    assertEquals("video", m["mediaType"])
    assertEquals(3500L, m["durationMs"])
    assertEquals("content://media/external_primary/video/media/42", m["uri"])
  }

  @Test
  fun imageIgnoresDuration() {
    assertNull(MediaRowMapper.map(image.copy(durationMs = 99), sdkInt = 34)["durationMs"])
  }

  @Test
  fun zeroWidthBecomesNull() {
    val m = MediaRowMapper.map(image.copy(width = 0, height = 0), sdkInt = 34)
    assertNull(m["width"])
    assertNull(m["height"])
  }

  @Test
  fun missingDateTakenFallsBackToDateAddedSecondsTimes1000() {
    assertEquals(1_700_000_000_000L, MediaRowMapper.map(image.copy(dateTakenMs = null), sdkInt = 34)["dateTakenMs"])
  }

  @Test
  fun pre29VolumeDefaultsToExternalPrimaryAndExternalUri() {
    val m = MediaRowMapper.map(image.copy(volumeName = null), sdkInt = 28)
    assertEquals("external_primary", m["volume"])
    assertEquals("content://media/external/images/media/42", m["uri"])
  }

  @Test
  fun pre29SdCardItemGetsItsCardVolume() {
    val m = MediaRowMapper.map(image.copy(volumeName = null, dataPath = "/storage/1A2B-3C4D/DCIM/a.png"), sdkInt = 28)
    assertEquals("1a2b-3c4d", m["volume"])
    assertEquals("content://media/external/images/media/42", m["uri"])
  }

  @Test
  fun pre29PrimaryPathStaysPrimary() {
    assertEquals("external_primary", MediaRowMapper.map(image.copy(volumeName = null), sdkInt = 26)["volume"])
  }

  @Test
  fun volumeFromPathHandlesOddPaths() {
    assertEquals("external_primary", MediaRowMapper.volumeFromPath(null))
    assertEquals("external_primary", MediaRowMapper.volumeFromPath("/sdcard/DCIM/a.png"))
    assertEquals("external_primary", MediaRowMapper.volumeFromPath("/storage/self/primary/a.png"))
    assertEquals("abcd-1234", MediaRowMapper.volumeFromPath("/storage/ABCD-1234/a.png"))
  }
}
