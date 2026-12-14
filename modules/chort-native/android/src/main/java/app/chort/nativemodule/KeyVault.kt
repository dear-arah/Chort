package app.chort.nativemodule

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import java.io.File
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec

/**
 * Generates Chort's 256-bit database key and keeps it only in wrapped form.
 *
 * The wrapping key is a non-exportable AES-256-GCM key in Android Keystore
 * (StrongBox when available). The wrapped blob lives in noBackupFilesDir:
 *   [version=1][iv: 12 bytes][ciphertext + GCM tag: 48 bytes]
 */
class KeyVault(
  private val context: Context,
  private val alias: String = "chort_db_kek",
  blobName: String = "chort_db_key.bin",
) {
  internal val blobFile: File = File(context.noBackupFilesDir, blobName)

  fun getOrCreateKeyHex(databaseExists: Boolean): String {
    val ks = keyStore()
    if (!blobFile.exists()) {
      if (databaseExists) throw ChortKeyException(ChortErrors.KEY_BLOB_MISSING)
      return create(ks)
    }
    // Alias gone = permanently invalidated. A failure to load it may be transient.
    if (!ks.containsAlias(alias)) throw ChortKeyException(ChortErrors.KEY_INVALIDATED)
    val kek = try {
      ks.getKey(alias, null) as? SecretKey
    } catch (e: Exception) {
      throw ChortKeyException(ChortErrors.KEYSTORE_UNAVAILABLE)
    } ?: throw ChortKeyException(ChortErrors.KEYSTORE_UNAVAILABLE)
    return unwrap(kek, blobFile.readBytes())
  }

  fun reset() {
    blobFile.delete()
    try {
      keyStore().deleteEntry(alias)
    } catch (e: Exception) {
      // alias already absent
    }
  }

  fun backing(): String {
    val kek = keyStore().getKey(alias, null) as? SecretKey ?: return "software"
    val info = SecretKeyFactory.getInstance(kek.algorithm, KEYSTORE)
      .getKeySpec(kek, KeyInfo::class.java) as KeyInfo
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      when (info.securityLevel) {
        KeyProperties.SECURITY_LEVEL_STRONGBOX -> "strongbox"
        KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "tee"
        else -> "software"
      }
    } else {
      @Suppress("DEPRECATION")
      if (info.isInsideSecureHardware) "tee" else "software"
    }
  }

  private fun create(ks: KeyStore): String {
    if (ks.containsAlias(alias)) ks.deleteEntry(alias)
    val kek = generateKek()
    val dbKey = ByteArray(KEY_BYTES).also { SecureRandom().nextBytes(it) }
    try {
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.ENCRYPT_MODE, kek)
      val iv = cipher.iv
      val sealed = cipher.doFinal(dbKey)
      val blob = ByteArray(1 + iv.size + sealed.size)
      blob[0] = BLOB_VERSION
      System.arraycopy(iv, 0, blob, 1, iv.size)
      System.arraycopy(sealed, 0, blob, 1 + iv.size, sealed.size)
      writeAtomically(blob)
      return dbKey.toHex()
    } catch (e: ChortKeyException) {
      throw e
    } catch (e: Exception) {
      throw ChortKeyException(ChortErrors.KEYSTORE_UNAVAILABLE)
    } finally {
      dbKey.fill(0)
    }
  }

  private fun unwrap(kek: SecretKey, blob: ByteArray): String {
    if (blob.size != 1 + IV_BYTES + KEY_BYTES + TAG_BYTES || blob[0] != BLOB_VERSION) {
      throw ChortKeyException(ChortErrors.UNWRAP_FAILED)
    }
    val plain = try {
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, kek, GCMParameterSpec(TAG_BYTES * 8, blob, 1, IV_BYTES))
      cipher.doFinal(blob, 1 + IV_BYTES, blob.size - 1 - IV_BYTES)
    } catch (e: AEADBadTagException) {
      throw ChortKeyException(ChortErrors.UNWRAP_FAILED)
    } catch (e: KeyPermanentlyInvalidatedException) {
      throw ChortKeyException(ChortErrors.KEY_INVALIDATED)
    } catch (e: Exception) {
      throw ChortKeyException(ChortErrors.KEYSTORE_UNAVAILABLE)
    }
    try {
      return plain.toHex()
    } finally {
      plain.fill(0)
    }
  }

  private fun generateKek(): SecretKey {
    fun spec(strongBox: Boolean): KeyGenParameterSpec {
      val b = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .setRandomizedEncryptionRequired(true)
      if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) b.setIsStrongBoxBacked(true)
      return b.build()
    }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
    return try {
      generator.init(spec(strongBox = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P))
      generator.generateKey()
    } catch (e: Exception) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && e is StrongBoxUnavailableException) {
        generator.init(spec(strongBox = false))
        generator.generateKey()
      } else {
        throw ChortKeyException(ChortErrors.KEYSTORE_UNAVAILABLE)
      }
    }
  }

  private fun writeAtomically(bytes: ByteArray) {
    val tmp = File(blobFile.parentFile, blobFile.name + ".tmp")
    tmp.writeBytes(bytes)
    if (!tmp.renameTo(blobFile)) {
      tmp.delete()
      throw ChortKeyException(ChortErrors.KEYSTORE_UNAVAILABLE)
    }
  }

  private fun keyStore(): KeyStore = try {
    KeyStore.getInstance(KEYSTORE).apply { load(null) }
  } catch (e: Exception) {
    throw ChortKeyException(ChortErrors.KEYSTORE_UNAVAILABLE)
  }

  private fun ByteArray.toHex(): String {
    val out = CharArray(size * 2)
    for (i in indices) {
      val v = this[i].toInt() and 0xff
      out[i * 2] = HEX[v ushr 4]
      out[i * 2 + 1] = HEX[v and 0x0f]
    }
    return String(out)
  }

  private companion object {
    const val KEYSTORE = "AndroidKeyStore"
    const val TRANSFORMATION = "AES/GCM/NoPadding"
    const val BLOB_VERSION: Byte = 1
    const val IV_BYTES = 12
    const val KEY_BYTES = 32
    const val TAG_BYTES = 16
    val HEX = "0123456789abcdef".toCharArray()
  }
}
