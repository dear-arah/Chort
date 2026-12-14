package app.chort.nativemodule

import java.io.ByteArrayOutputStream
import java.util.zip.CRC32
import java.util.zip.Deflater

/** Tiny synthetic media for tests: a valid PNG of a given size and a minimal MP4 header. */
object Fixtures {
  fun png(width: Int, height: Int): ByteArray {
    val out = ByteArrayOutputStream()
    out.write(byteArrayOf(0x89.toByte(), 'P'.code.toByte(), 'N'.code.toByte(), 'G'.code.toByte(), 13, 10, 26, 10))
    val ihdr = ByteArrayOutputStream().apply {
      writeInt(width); writeInt(height); write(8); write(2); write(0); write(0); write(0)
    }.toByteArray()
    chunk(out, "IHDR", ihdr)
    val raw = ByteArrayOutputStream()
    repeat(height) { raw.write(0); repeat(width * 3) { raw.write(0x80) } }
    val deflater = Deflater().apply { setInput(raw.toByteArray()); finish() }
    val buf = ByteArray(1024)
    val idat = ByteArrayOutputStream()
    while (!deflater.finished()) idat.write(buf, 0, deflater.deflate(buf))
    chunk(out, "IDAT", idat.toByteArray())
    chunk(out, "IEND", ByteArray(0))
    return out.toByteArray()
  }

  /** An ftyp box only; MediaStore indexes it as video/mp4 by MIME type. */
  fun mp4(): ByteArray = ByteArrayOutputStream().apply {
    writeInt(24); write("ftypisom".toByteArray()); writeInt(0x200); write("isommp41".toByteArray())
  }.toByteArray()

  private fun chunk(out: ByteArrayOutputStream, type: String, data: ByteArray) {
    out.writeInt(data.size)
    val typed = type.toByteArray() + data
    out.write(typed)
    out.writeInt(CRC32().apply { update(typed) }.value.toInt())
  }

  private fun ByteArrayOutputStream.writeInt(v: Int) {
    write(v ushr 24 and 0xff); write(v ushr 16 and 0xff); write(v ushr 8 and 0xff); write(v and 0xff)
  }
}
