package expo.modules.dotlibrary

import android.content.ContentUris
import android.net.Uri
import android.provider.MediaStore
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DotLibraryModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DotLibrary")

    AsyncFunction("getSongs") {
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any>>()
      val m = MediaStore.Audio.Media
      val out = mutableListOf<Map<String, Any>>()
      val proj = arrayOf(m._ID, m.TITLE, m.ARTIST, m.ALBUM, m.DURATION, m.ALBUM_ID)
      ctx.contentResolver.query(
        m.EXTERNAL_CONTENT_URI, proj,
        "${m.IS_MUSIC} != 0 AND ${m.DURATION} > 30000", null,
        "${m.TITLE} COLLATE NOCASE ASC"
      )?.use { c ->
        while (c.moveToNext()) {
          val id = c.getLong(0)
          val artist = c.getString(2)?.takeIf { it != "<unknown>" } ?: "Unknown artist"
          out.add(
            mapOf(
              "id" to id.toString(),
              "title" to (c.getString(1) ?: "Unknown"),
              "artist" to artist,
              "album" to (c.getString(3) ?: ""),
              "durationMs" to c.getLong(4),
              "uri" to ContentUris.withAppendedId(m.EXTERNAL_CONTENT_URI, id).toString(),
              "art" to ContentUris.withAppendedId(Uri.parse("content://media/external/audio/albumart"), c.getLong(5)).toString()
            )
          )
        }
      }
      out
    }
  }
}
