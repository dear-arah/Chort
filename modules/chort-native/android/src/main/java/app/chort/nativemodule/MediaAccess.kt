package app.chort.nativemodule

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

/** Current gallery access: "full", "partial" (Android 14+ "Select photos") or "denied". */
object MediaAccess {
  fun level(context: Context): String {
    fun granted(p: String) = context.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    return when {
      Build.VERSION.SDK_INT >= 33 &&
        (granted("android.permission.READ_MEDIA_IMAGES") || granted("android.permission.READ_MEDIA_VIDEO")) -> "full"
      Build.VERSION.SDK_INT >= 34 && granted("android.permission.READ_MEDIA_VISUAL_USER_SELECTED") -> "partial"
      Build.VERSION.SDK_INT <= 32 && granted("android.permission.READ_EXTERNAL_STORAGE") -> "full"
      else -> "denied"
    }
  }
}
