package expo.modules.dotmedia

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/** Full-screen lyrics shown over the lock screen. Tap to close; it also closes when the screen turns off or the phone unlocks. */
class LockLyricsActivity : Activity() {
  companion object {
    @Volatile private var instance: LockLyricsActivity? = null
    fun refresh() { instance?.let { a -> a.runOnUiThread { a.render() } } }
    fun close() { instance?.let { a -> a.runOnUiThread { a.finish() } } }
  }

  private lateinit var prev: TextView
  private lateinit var cur: TextView
  private lateinit var next: TextView
  private lateinit var meta: TextView

  private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

  private fun label(size: Float, color: Int, bold: Boolean) = TextView(this).apply {
    textSize = size; setTextColor(color); gravity = Gravity.CENTER
    if (bold) typeface = Typeface.DEFAULT_BOLD
    setLineSpacing(0f, 1.1f)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true)
    else @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
    window.setBackgroundDrawable(ColorDrawable(0xE6000000.toInt()))

    prev = label(16f, 0x66FFFFFF, false)
    cur = label(30f, Color.WHITE, true)
    next = label(16f, 0x66FFFFFF, false)
    meta = label(13f, 0x99FFFFFF.toInt(), false)
    val hint = label(11f, 0x55FFFFFF, false).apply { text = "Tap to close" }

    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
      setPadding(dp(32), 0, dp(32), 0)
      addView(prev); addView(cur, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(20); bottomMargin = dp(20) }); addView(next)
    }
    val root = FrameLayout(this)
    root.addView(column, FrameLayout.LayoutParams(-1, -1))
    root.addView(meta, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM).apply { bottomMargin = dp(88); leftMargin = dp(32); rightMargin = dp(32) })
    root.addView(hint, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM).apply { bottomMargin = dp(40) })
    root.setOnClickListener { finish() }
    setContentView(root)
    instance = this
    render()
  }

  fun render() {
    val line = DotMediaCore.lyric("cur")
    val title = DotMediaCore.lyric("songTitle")
    if (line.isEmpty()) { prev.text = ""; next.text = ""; cur.text = title.ifEmpty { "Now playing" } }
    else { prev.text = DotMediaCore.lyric("prev"); cur.text = line; next.text = DotMediaCore.lyric("next") }
    meta.text = listOf(title, DotMediaCore.lyric("songArtist")).filter { it.isNotEmpty() }.joinToString("  ·  ")
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    super.onDestroy()
  }
}
