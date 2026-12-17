package expo.modules.dotlibrary

import android.content.ContentUris
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

private val AUDIO = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI

class DotLibraryModule : Module() {
  private fun coverDir(): File? {
    val ctx = appContext.reactContext ?: return null
    return File(ctx.cacheDir, "covers").also { it.mkdirs() }
  }

  // One cover per album when there is an album id, otherwise one per song.
  private fun coverKey(songId: Long, albumId: Long) = if (albumId > 0) "a$albumId" else "s$songId"

  private fun isUnknown(v: String?): Boolean {
    val s = v?.trim().orEmpty()
    return s.isEmpty() || s.equals("<unknown>", true) || s.equals("unknown", true) || s.equals("unknown artist", true)
  }

  /** Writes a cover JPEG for this song (embedded art or album art). Returns true when a file exists. */
  private fun makeCover(songId: Long, albumId: Long): Boolean {
    val ctx = appContext.reactContext ?: return false
    val dir = coverDir() ?: return false
    val out = File(dir, coverKey(songId, albumId) + ".jpg")
    if (out.exists() && out.length() > 0) return true
    val uri = ContentUris.withAppendedId(AUDIO, songId)
    var bmp: Bitmap? = null
    try {
      if (Build.VERSION.SDK_INT >= 29) bmp = ctx.contentResolver.loadThumbnail(uri, Size(512, 512), null)
    } catch (_: Throwable) { }
    if (bmp == null) {
      try {
        val r = MediaMetadataRetriever()
        try {
          r.setDataSource(ctx, uri)
          r.embeddedPicture?.let { bmp = BitmapFactory.decodeByteArray(it, 0, it.size) }
        } finally { r.release() }
      } catch (_: Throwable) { }
    }
    val b = bmp ?: return false
    return try {
      FileOutputStream(out).use { b.compress(Bitmap.CompressFormat.JPEG, 88, it) }
      true
    } catch (_: Throwable) { out.delete(); false }
  }

  private fun fileArtist(songId: Long): String {
    val ctx = appContext.reactContext ?: return ""
    return try {
      val r = MediaMetadataRetriever()
      try {
        r.setDataSource(ctx, ContentUris.withAppendedId(AUDIO, songId))
        val a = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)
        val aa = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST)
        val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_WRITER)
        listOf(a, aa, w).firstOrNull { !isUnknown(it) }?.trim().orEmpty()
      } finally { r.release() }
    } catch (_: Throwable) { "" }
  }

  override fun definition() = ModuleDefinition {
    Name("DotLibrary")

    AsyncFunction("getSongs") {
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any>>()
      val out = mutableListOf<Map<String, Any>>()
      val dir = coverDir()
      val cols = mutableListOf(
        MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
        MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.ALBUM_ID,
        MediaStore.Audio.Media.DISPLAY_NAME
      )
      if (Build.VERSION.SDK_INT >= 29) cols.add(MediaStore.Audio.Media.RELATIVE_PATH)
      val proj = cols.toTypedArray()
      ctx.contentResolver.query(
        AUDIO, proj,
        "${MediaStore.Audio.Media.IS_MUSIC} != 0 AND ${MediaStore.Audio.Media.DURATION} > 30000", null,
        "${MediaStore.Audio.Media.TITLE} COLLATE NOCASE ASC"
      )?.use { c ->
        while (c.moveToNext()) {
          val id = c.getLong(0)
          val albumId = c.getLong(5)
          var title = c.getString(1)?.takeIf { it.isNotBlank() } ?: ""
          var artist = c.getString(2)
          val fileName = (c.getString(6) ?: "").substringBeforeLast('.')

          // "Artist - Title" file names are common when the tags are missing.
          if (isUnknown(artist) && fileName.contains(" - ")) {
            val left = fileName.substringBefore(" - ").trim()
            val right = fileName.substringAfter(" - ").trim()
            if (left.isNotEmpty() && right.isNotEmpty()) {
              artist = left
              if (title.isEmpty() || title.equals(fileName, true)) title = right
            }
          }
          if (title.isEmpty()) title = fileName.ifEmpty { "Unknown" }

          val rp = c.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
          val folder = if (rp >= 0) (c.getString(rp) ?: "").trimEnd('/').substringAfterLast('/') else ""
          val cover = dir?.let { File(it, coverKey(id, albumId) + ".jpg") }
          val map = mutableMapOf<String, Any>(
            "id" to id.toString(),
            "title" to title,
            "artist" to (if (isUnknown(artist)) "Unknown artist" else artist!!.trim()),
            "album" to (c.getString(3)?.takeIf { !isUnknown(it) && it != "Music" } ?: ""),
            "durationMs" to c.getLong(4),
            "uri" to ContentUris.withAppendedId(AUDIO, id).toString(),
            "albumId" to albumId.toDouble(),
            "folder" to folder
          )
          if (cover != null && cover.exists() && cover.length() > 0) map["art"] = Uri.fromFile(cover).toString()
          out.add(map)
        }
      }
      out
    }

    // Builds any missing covers and reads artists from the files' own tags. Returns what it found,
    // so the app can refresh without a full rescan. Runs on a background thread.
    AsyncFunction("prepareMetadata") { ids: List<String>, unknownIds: List<String> ->
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyMap<String, Any>()
      val covers = mutableMapOf<String, String>()
      val artists = mutableMapOf<String, String>()
      val dir = coverDir()
      val wanted = ids.toSet()
      ctx.contentResolver.query(
        AUDIO, arrayOf(MediaStore.Audio.Media._ID, MediaStore.Audio.Media.ALBUM_ID), null, null, null
      )?.use { c ->
        val done = mutableSetOf<String>()
        while (c.moveToNext()) {
          val id = c.getLong(0)
          if (!wanted.contains(id.toString())) continue
          val albumId = c.getLong(1)
          val key = coverKey(id, albumId)
          val file = dir?.let { File(it, "$key.jpg") }
          if (file != null && file.exists() && file.length() > 0) continue
          if (albumId > 0 && !done.add(key)) continue
          if (makeCover(id, albumId) && file != null) covers[key] = Uri.fromFile(file).toString()
        }
      }
      for (id in unknownIds) {
        val a = id.toLongOrNull()?.let { fileArtist(it) }.orEmpty()
        if (a.isNotEmpty()) artists[id] = a
      }
      mapOf<String, Any>("covers" to covers, "artists" to artists)
    }
  }
}
