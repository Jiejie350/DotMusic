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
      val out = mutableListOf<Map<String, Any>>()
      val proj = arrayOf(MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.ALBUM_ID)
      ctx.contentResolver.query(
        MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, proj,
        "${MediaStore.Audio.Media.IS_MUSIC} != 0 AND ${MediaStore.Audio.Media.DURATION} > 30000", null,
        "${MediaStore.Audio.Media.TITLE} COLLATE NOCASE ASC"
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
              "uri" to ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id).toString(),
              "art" to ContentUris.withAppendedId(Uri.parse("content://media/external/audio/albumart"), c.getLong(5)).toString()
            )
          )
        }
      }
      out
    }
  }
}
