package app.chort.nativemodule

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

/**
 * Inserts its own fixture media (test code only; production code never writes
 * media), then checks the read-only scanner sees them correctly.
 */
@RunWith(AndroidJUnit4::class)
class MediaScannerTest {
  private lateinit var context: Context
  private lateinit var folder: String
  private val inserted = mutableListOf<Uri>()

  @Before
  fun setUp() {
    context = ApplicationProvider.getApplicationContext()
    val ui = InstrumentationRegistry.getInstrumentation().uiAutomation
    val pkg = context.packageName
    if (Build.VERSION.SDK_INT >= 33) {
      ui.grantRuntimePermission(pkg, "android.permission.READ_MEDIA_IMAGES")
      ui.grantRuntimePermission(pkg, "android.permission.READ_MEDIA_VIDEO")
    } else {
      ui.grantRuntimePermission(pkg, "android.permission.READ_EXTERNAL_STORAGE")
    }
    folder = "ChortTest-" + UUID.randomUUID().toString().take(8)
    repeat(3) { insertImage(it) }
    insertVideo()
  }

  @After
  fun tearDown() {
    inserted.forEach { context.contentResolver.delete(it, null, null) }
  }

  private fun insertImage(i: Int) {
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, "chort_test_$i.png")
      put(MediaStore.MediaColumns.MIME_TYPE, "image/png")
      put(MediaStore.MediaColumns.RELATIVE_PATH, "Pictures/$folder")
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val uri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)!!
    context.contentResolver.openOutputStream(uri)!!.use { it.write(Fixtures.png(4 + i, 3)) }
    publish(uri)
    inserted += uri
  }

  private fun insertVideo() {
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, "chort_test_clip.mp4")
      put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
      put(MediaStore.MediaColumns.RELATIVE_PATH, "Movies/$folder")
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val uri = context.contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)!!
    context.contentResolver.openOutputStream(uri)!!.use { it.write(Fixtures.mp4()) }
    publish(uri)
    inserted += uri
  }

  /** Clearing IS_PENDING makes MediaStore scan the file synchronously (fills width/height). */
  private fun publish(uri: Uri) {
    context.contentResolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
  }

  private fun testBuckets(scanner: MediaScanner) =
    scanner.listBuckets().filter { (it["name"] as String) == folder }.map { it["bucketId"] as String }

  private fun scanAll(scanner: MediaScanner, buckets: List<String>?, limit: Int): List<Map<String, Any?>> {
    val out = mutableListOf<Map<String, Any?>>()
    var after = 0L
    while (true) {
      val page = scanner.queryPage(after, buckets, limit)
      out += page.items
      after = page.lastId ?: break
    }
    return out
  }

  @Test
  fun pagesThroughAllItemsWithoutDuplicates() {
    val scanner = MediaScanner(context)
    val items = scanAll(scanner, testBuckets(scanner), limit = 2)
    assertEquals(4, items.size)
    assertEquals(4, items.map { it["mediaStoreId"] }.toSet().size)
  }

  @Test
  fun bucketFilterReturnsOnlyTestBucket() {
    val scanner = MediaScanner(context)
    val items = scanAll(scanner, testBuckets(scanner), limit = 50)
    assertTrue(items.all { (it["bucketName"] as String) == folder })
  }

  @Test
  fun listBucketsIncludesTestBucketsWithCounts() {
    val scanner = MediaScanner(context)
    val counts = scanner.listBuckets().filter { (it["name"] as String) == folder }.sumOf { it["count"] as Int }
    assertEquals(4, counts)
  }

  @Test
  fun imagesHaveDimensionsAndVideoHasType() {
    val scanner = MediaScanner(context)
    val items = scanAll(scanner, testBuckets(scanner), limit = 50)
    val images = items.filter { it["mediaType"] == "image" }
    assertEquals(3, images.size)
    assertTrue(images.all { (it["width"] as Int?) in 4..6 && it["height"] == 3 })
    val video = items.single { it["mediaType"] == "video" }
    assertEquals("video/mp4", video["mimeType"])
    assertTrue((video["uri"] as String).contains("/video/media/"))
  }

  @Test
  fun accessLevelIsFullWhenReadPermissionsGranted() {
    assertEquals("full", MediaAccess.level(context))
  }
}
