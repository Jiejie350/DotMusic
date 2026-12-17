package expo.modules.dotmedia

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

class DotMediaService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val n = DotMediaCore.notification
    if (n == null) { stopSelf(); return START_NOT_STICKY }
    if (Build.VERSION.SDK_INT >= 29) startForeground(DotMediaCore.ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    else startForeground(DotMediaCore.ID, n)
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    DotMediaCore.running = false
    super.onDestroy()
  }
}
