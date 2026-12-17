package expo.modules.dotmedia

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
    Function("stop") {
      appContext.reactContext?.let { DotMediaCore.stop(it) }
    }
  }
}
