package expo.modules.dotmedia

import android.app.Notification
import android.app.NotificationChannel
import android.app.KeyguardManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import java.net.URL

internal object DotMediaCore {
  const val CHANNEL = "dot_playback"
  const val ID = 4207
  const val PREV = "dot.media.PREV"
  const val NEXT = "dot.media.NEXT"
  const val TOGGLE = "dot.media.TOGGLE"

  var listener: ((String, Double) -> Unit)? = null
  @Volatile var notification: Notification? = null
  @Volatile var running = false

  private var session: MediaSession? = null
  private var info: Map<String, Any?> = emptyMap()
  private var artKey = ""
  private var artBmp: Bitmap? = null
  private var appCtx: Context? = null

  private fun s(k: String) = (info[k] as? String).orEmpty()
  private fun n(k: String) = (info[k] as? Number)?.toLong() ?: 0L
  private fun playing() = info["playing"] as? Boolean ?: false

  // What the lock screen overlay shows.
  fun lyric(k: String) = (info[k] as? String).orEmpty()
  fun overlayOn() = info["overlay"] as? Boolean ?: false

  /** The screen just turned on. If the phone is locked and music plays, put the lyrics over the lock screen. */
  fun onScreenOn(ctx: Context) {
    if (!overlayOn() || !playing()) return
    val km = ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
    if (!km.isKeyguardLocked) return
    val intent = Intent(ctx, LockLyricsActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val canFull = Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()
    if (Build.VERSION.SDK_INT < 29 || Settings.canDrawOverlays(ctx)) {
      try { ctx.startActivity(intent); return } catch (_: Throwable) { /* try the notification route */ }
    }
    if (!canFull) return
    // Full-screen notification: the system opens the activity over the lock screen.
    if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("dot_lock") == null) {
      nm.createNotificationChannel(NotificationChannel("dot_lock", "Lock screen lyrics", NotificationManager.IMPORTANCE_HIGH).apply { setShowBadge(false); setSound(null, null) })
    }
    val pi = PendingIntent.getActivity(ctx, 77, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, "dot_lock") else @Suppress("DEPRECATION") Notification.Builder(ctx)
    nm.notify(4208, b.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle(s("title")).setContentText(s("artist"))
      .setCategory(Notification.CATEGORY_ALARM).setFullScreenIntent(pi, true).setAutoCancel(true).build())
    Handler(Looper.getMainLooper()).postDelayed({ nm.cancel(4208) }, 4000)
  }

  fun lockAccess(ctx: Context): Boolean = Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(ctx)

  private fun ensure(ctx: Context): MediaSession {
    session?.let { return it }
    val m = MediaSession(ctx, "DotMusic")
    m.setCallback(object : MediaSession.Callback() {
      override fun onPlay() { listener?.invoke("play", 0.0) }
      override fun onPause() { listener?.invoke("pause", 0.0) }
      override fun onSkipToNext() { listener?.invoke("next", 0.0) }
      override fun onSkipToPrevious() { listener?.invoke("prev", 0.0) }
      override fun onSeekTo(pos: Long) { listener?.invoke("seek", pos.toDouble()) }
    })
    m.isActive = true
    session = m
    return m
  }

  fun update(ctx: Context, data: Map<String, Any?>) {
    appCtx = ctx.applicationContext
    info = data
    val art = s("art")
    if (art != artKey) {
      artKey = art
      artBmp = null
      if (art.isNotEmpty()) Thread {
        val bmp = try {
          if (art.startsWith("http")) URL(art).openStream().use { BitmapFactory.decodeStream(it) }
          else BitmapFactory.decodeFile(art.removePrefix("file://"))
        } catch (_: Throwable) { null }
        if (bmp != null && art == artKey) { artBmp = bmp; rebuild() }
      }.start()
    }
    rebuild()
    LockLyricsActivity.refresh()
  }

  @Synchronized
  private fun rebuild() {
    val ctx = appCtx ?: return
    val m = ensure(ctx)
    val playing = playing()
    val dur = n("durationMs")

    val md = MediaMetadata.Builder()
      .putString(MediaMetadata.METADATA_KEY_TITLE, s("title"))
      .putString(MediaMetadata.METADATA_KEY_ARTIST, s("artist"))
      .putString(MediaMetadata.METADATA_KEY_ALBUM, s("album"))
    if (dur > 0) md.putLong(MediaMetadata.METADATA_KEY_DURATION, dur)
    artBmp?.let { md.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, it) }
    m.setMetadata(md.build())

    m.setPlaybackState(
      PlaybackState.Builder()
        .setActions(
          PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
            PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO
        )
        .setState(
          if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
          n("positionMs"), if (playing) 1f else 0f
        )
        .build()
    )

    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val b = if (Build.VERSION.SDK_INT >= 26) {
      if (nm.getNotificationChannel(CHANNEL) == null) {
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Playback", NotificationManager.IMPORTANCE_LOW).apply {
          setShowBadge(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        })
      }
      Notification.Builder(ctx, CHANNEL)
    } else {
      @Suppress("DEPRECATION") Notification.Builder(ctx)
    }

    fun act(icon: Int, label: String, action: String): Notification.Action {
      val pi = PendingIntent.getBroadcast(
        ctx, action.hashCode(), Intent(ctx, DotMediaReceiver::class.java).setAction(action),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      )
      return Notification.Action.Builder(Icon.createWithResource(ctx, icon), label, pi).build()
    }

    b.setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle(s("title"))
      .setContentText(s("artist"))
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOnlyAlertOnce(true)
      .setOngoing(playing)
      .setShowWhen(false)
      .addAction(act(android.R.drawable.ic_media_previous, "Previous", PREV))
      .addAction(
        if (playing) act(android.R.drawable.ic_media_pause, "Pause", TOGGLE)
        else act(android.R.drawable.ic_media_play, "Play", TOGGLE)
      )
      .addAction(act(android.R.drawable.ic_media_next, "Next", NEXT))
      .setStyle(Notification.MediaStyle().setMediaSession(m.sessionToken).setShowActionsInCompactView(0, 1, 2))
    artBmp?.let { b.setLargeIcon(it) }
    ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
      b.setContentIntent(PendingIntent.getActivity(ctx, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }
    val note = b.build()
    notification = note

    if (running) {
      nm.notify(ID, note)
    } else {
      val svc = Intent(ctx, DotMediaService::class.java)
      try {
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(svc) else ctx.startService(svc)
        running = true
      } catch (_: Throwable) { nm.notify(ID, note) }
    }
  }

  fun stop(ctx: Context) {
    ctx.stopService(Intent(ctx, DotMediaService::class.java))
    running = false
    session?.release(); session = null
    (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(ID)
  }
}
