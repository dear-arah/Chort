package app.chort.nativemodule

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.security.KeyStore
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class KeyVaultTest {
  private lateinit var context: Context
  private lateinit var alias: String
  private lateinit var vault: KeyVault

  @Before
  fun setUp() {
    context = ApplicationProvider.getApplicationContext()
    val id = UUID.randomUUID().toString()
    alias = "test_kek_$id"
    vault = KeyVault(context, alias, "test_key_$id.bin")
  }

  @After
  fun tearDown() {
    vault.reset()
  }

  private fun keyStore() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun hexToBytes(hex: String) = ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

  private fun expectCode(code: String, block: () -> Unit) {
    try {
      block()
      fail("expected $code")
    } catch (e: ChortKeyException) {
      assertEquals(code, e.code)
    }
  }

  @Test
  fun createsHexKeyOf64Chars() {
    val key = vault.getOrCreateKeyHex(databaseExists = false)
    assertTrue(Regex("^[0-9a-f]{64}$").matches(key))
  }

  @Test
  fun returnsSameKeyOnSecondCall() {
    val first = vault.getOrCreateKeyHex(databaseExists = false)
    assertEquals(first, vault.getOrCreateKeyHex(databaseExists = true))
  }

  @Test
  fun blobDoesNotContainPlaintextKey() {
    val key = hexToBytes(vault.getOrCreateKeyHex(databaseExists = false))
    val blob = vault.blobFile.readBytes()
    assertEquals(1, blob[0].toInt())
    assertEquals(1 + 12 + 32 + 16, blob.size)
    for (i in 0..blob.size - key.size) {
      assertFalse(blob.copyOfRange(i, i + key.size).contentEquals(key))
    }
  }

  @Test
  fun throwsKeyBlobMissingWhenDbExistsButBlobMissing() {
    expectCode(ChortErrors.KEY_BLOB_MISSING) { vault.getOrCreateKeyHex(databaseExists = true) }
  }

  @Test
  fun throwsKeyInvalidatedWhenAliasDeleted() {
    vault.getOrCreateKeyHex(databaseExists = false)
    keyStore().deleteEntry(alias)
    expectCode(ChortErrors.KEY_INVALIDATED) { vault.getOrCreateKeyHex(databaseExists = true) }
  }

  @Test
  fun throwsUnwrapFailedWhenBlobTampered() {
    vault.getOrCreateKeyHex(databaseExists = false)
    val blob = vault.blobFile.readBytes()
    blob[blob.size - 1] = (blob[blob.size - 1].toInt() xor 0x01).toByte()
    vault.blobFile.writeBytes(blob)
    expectCode(ChortErrors.UNWRAP_FAILED) { vault.getOrCreateKeyHex(databaseExists = true) }
  }

  @Test
  fun resetRemovesBlobAndAliasThenNewKeyDiffers() {
    val first = vault.getOrCreateKeyHex(databaseExists = false)
    vault.reset()
    assertFalse(vault.blobFile.exists())
    assertFalse(keyStore().containsAlias(alias))
    assertNotEquals(first, vault.getOrCreateKeyHex(databaseExists = false))
  }

  @Test
  fun blobLivesInNoBackupFilesDir() {
    vault.getOrCreateKeyHex(databaseExists = false)
    assertEquals(context.noBackupFilesDir.canonicalPath, vault.blobFile.parentFile!!.canonicalPath)
  }

  @Test
  fun reportsHardwareBacking() {
    vault.getOrCreateKeyHex(databaseExists = false)
    assertTrue(vault.backing() in setOf("strongbox", "tee", "software"))
  }
}
