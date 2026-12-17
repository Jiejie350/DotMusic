package expo.modules.dotmedia

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class DotMediaReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      DotMediaCore.PREV -> DotMediaCore.listener?.invoke("prev", 0.0)
      DotMediaCore.NEXT -> DotMediaCore.listener?.invoke("next", 0.0)
      DotMediaCore.TOGGLE -> DotMediaCore.listener?.invoke("toggle", 0.0)
    }
  }
}
