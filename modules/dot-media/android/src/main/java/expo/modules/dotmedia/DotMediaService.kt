package expo.modules.dotmedia

import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

class DotMediaService : Service() {
  private var listening = false
  private val screen = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      when (intent.action) {
        Intent.ACTION_SCREEN_ON -> DotMediaCore.onScreenOn(context)
        Intent.ACTION_SCREEN_OFF, Intent.ACTION_USER_PRESENT -> LockLyricsActivity.close()
      }
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val n = DotMediaCore.notification
    if (n == null) { stopSelf(); return START_NOT_STICKY }
    if (Build.VERSION.SDK_INT >= 29) startForeground(DotMediaCore.ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    else startForeground(DotMediaCore.ID, n)
    if (!listening) {
      listening = true
      val f = IntentFilter().apply { addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_SCREEN_OFF); addAction(Intent.ACTION_USER_PRESENT) }
      registerReceiver(screen, f)
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    if (listening) { try { unregisterReceiver(screen) } catch (_: Throwable) { }; listening = false }
    DotMediaCore.running = false
    super.onDestroy()
  }
}
