package expo.modules.dotmedia

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import java.net.URL
import android.net.Uri
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DotMediaModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DotMedia")
    Events("onAction")

    OnCreate {
      DotMediaCore.listener = { action, position -> sendEvent("onAction", mapOf("action" to action, "position" to position)) }
    }
    OnDestroy { DotMediaCore.listener = null }

    Function("update") { data: Map<String, Any?> ->
      appContext.reactContext?.let { DotMediaCore.update(it, data) }
    }
    // The overlay needs "Display over other apps" so Android lets the app open it from the background.
    Function("lockAccess") { appContext.reactContext?.let { DotMediaCore.lockAccess(it) } ?: false }
    Function("openLockSettings") {
      appContext.reactContext?.let {
        it.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + it.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }
    // The two main colors of a cover, for the player background. ["#RRGGBB", "#RRGGBB" or ""].
    AsyncFunction("palette") { url: String ->
      val bmp: Bitmap? = try {
        if (url.startsWith("http")) URL(url).openStream().use { BitmapFactory.decodeStream(it) }
        else BitmapFactory.decodeFile(url.removePrefix("file://"))
      } catch (_: Throwable) { null }
      if (bmp == null) return@AsyncFunction listOf("", "")
      val n = 24
      val sm = Bitmap.createScaledBitmap(bmp, n, n, true)
      val w = DoubleArray(12); val r = DoubleArray(12); val g = DoubleArray(12); val b = DoubleArray(12)
      val hsv = FloatArray(3)
      var ar = 0.0; var ag = 0.0; var ab = 0.0
      for (y in 0 until n) for (x in 0 until n) {
        val c = sm.getPixel(x, y)
        val cr = Color.red(c).toDouble(); val cg = Color.green(c).toDouble(); val cb = Color.blue(c).toDouble()
        ar += cr; ag += cg; ab += cb
        Color.colorToHSV(c, hsv)
        val weight = (hsv[1] * hsv[2]).toDouble()
        if (hsv[2] < 0.15f || weight < 0.05) continue
        val k = (hsv[0] / 30f).toInt() % 12
        w[k] += weight; r[k] += cr * weight; g[k] += cg * weight; b[k] += cb * weight
      }
      fun hex(rr: Double, gg: Double, bb: Double) =
        String.format("#%02X%02X%02X", rr.toInt().coerceIn(0, 255), gg.toInt().coerceIn(0, 255), bb.toInt().coerceIn(0, 255))
      val b1 = (0 until 12).maxByOrNull { w[it] } ?: 0
      if (w[b1] < 0.5) return@AsyncFunction listOf(hex(ar / (n * n), ag / (n * n), ab / (n * n)), "")
      val b2 = (0 until 12).filter { k ->
        val d = Math.abs(k - b1); minOf(d, 12 - d) >= 2 && w[k] >= w[b1] * 0.18
      }.maxByOrNull { w[it] }
      listOf(
        hex(r[b1] / w[b1], g[b1] / w[b1], b[b1] / w[b1]),
        if (b2 != null) hex(r[b2] / w[b2], g[b2] / w[b2], b[b2] / w[b2]) else ""
      )
    }
    Function("stop") {
      appContext.reactContext?.let { DotMediaCore.stop(it) }
    }
  }
}
