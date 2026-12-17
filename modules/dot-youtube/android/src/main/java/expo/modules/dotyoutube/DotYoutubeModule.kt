package expo.modules.dotyoutube

import android.webkit.CookieManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.downloader.Downloader
import org.schabi.newpipe.extractor.downloader.Request
import org.schabi.newpipe.extractor.downloader.Response
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException
import org.schabi.newpipe.extractor.playlist.PlaylistInfo
import org.schabi.newpipe.extractor.playlist.PlaylistInfoItem
import org.schabi.newpipe.extractor.stream.DeliveryMethod
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private const val UA = "Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0"

private object Http : Downloader() {
  private val client = OkHttpClient.Builder().callTimeout(20, TimeUnit.SECONDS).build()

  override fun execute(request: Request): Response {
    val method = request.httpMethod()
    val body = request.dataToSend()?.toRequestBody()
      ?: if (method == "POST") ByteArray(0).toRequestBody() else null
    val b = okhttp3.Request.Builder().url(request.url()).method(method, body).header("User-Agent", UA)
    for ((name, values) in request.headers()) {
      b.removeHeader(name)
      values.forEach { b.addHeader(name, it) }
    }
    client.newCall(b.build()).execute().use { r ->
      if (r.code == 429) throw ReCaptchaException("YouTube is rate limiting this connection", request.url())
      return Response(r.code, r.message, r.headers.toMultimap(), r.body?.string(), r.request.url.toString())
    }
  }
}

// Expo runs AsyncFunctions on one shared thread, so network work gets its own threads.
private val pool = Executors.newFixedThreadPool(6)

private fun bg(promise: Promise, block: () -> Any?) {
  pool.execute {
    try {
      promise.resolve(block())
    } catch (e: Throwable) {
      promise.reject("ERR_DOT_YOUTUBE", e.message ?: e.toString(), e)
    }
  }
}

class DotYoutubeModule : Module() {
  private val service by lazy {
    NewPipe.init(Http)
    ServiceList.YouTube
  }

  override fun definition() = ModuleDefinition {
    Name("DotYoutube")

    AsyncFunction("search") { provider: String, query: String, promise: Promise -> bg(promise) {
      service // initialises NewPipe
      val extractor = if (provider == "soundcloud") ServiceList.SoundCloud.getSearchExtractor(query, listOf("tracks"), "")
        else service.getSearchExtractor(query, listOf("music_songs"), "")
      extractor.fetchPage()
      extractor.initialPage.items.filterIsInstance<StreamInfoItem>().take(25).map {
        mapOf(
          "url" to it.url,
          "title" to it.name,
          "artist" to (it.uploaderName ?: ""),
          "durationMs" to (it.duration.coerceAtLeast(0) * 1000).toDouble(),
          "art" to (it.thumbnails.maxByOrNull { t -> t.height }?.url ?: "")
        )
      }
    } }

    // Albums or playlists from YouTube Music search, for the home page shelves.
    AsyncFunction("browse") { kind: String, query: String, promise: Promise -> bg(promise) {
      service // initialises NewPipe
      val filter = if (kind == "albums") "music_albums" else "music_playlists"
      val extractor = service.getSearchExtractor(query, listOf(filter), "")
      extractor.fetchPage()
      extractor.initialPage.items.filterIsInstance<PlaylistInfoItem>().take(15).map {
        mapOf(
          "url" to it.url,
          "title" to it.name,
          "artist" to (it.uploaderName ?: ""),
          "art" to (it.thumbnails.maxByOrNull { t -> t.height }?.url ?: "")
        )
      }
    } }

    // Tracks inside an album or playlist (first page, up to 100).
    AsyncFunction("tracks") { url: String, promise: Promise -> bg(promise) {
      service // initialises NewPipe
      PlaylistInfo.getInfo(service, url).relatedItems.filterIsInstance<StreamInfoItem>().take(100).map {
        mapOf(
          "url" to it.url,
          "title" to it.name,
          "artist" to (it.uploaderName ?: ""),
          "durationMs" to (it.duration.coerceAtLeast(0) * 1000).toDouble(),
          "art" to (it.thumbnails.maxByOrNull { t -> t.height }?.url ?: "")
        )
      }
    } }

    // The Google sign-in page keeps its login in the WebView's cookie jar; these read and clear it.
    Function("cookies") { url: String -> CookieManager.getInstance().getCookie(url) ?: "" }
    Function("clearCookies") {
      CookieManager.getInstance().removeAllCookies(null)
      CookieManager.getInstance().flush()
    }

    AsyncFunction("resolve") { url: String, promise: Promise -> bg(promise) {
      service // initialises NewPipe
      val all = StreamInfo.getInfo(NewPipe.getServiceByUrl(url), url).audioStreams.filter { it.isUrl }
      val streams = all.filter { it.deliveryMethod == DeliveryMethod.PROGRESSIVE_HTTP }
        .ifEmpty { all.filter { it.deliveryMethod == DeliveryMethod.HLS } }
      val best = streams.filter { it.format?.suffix == "m4a" }.maxByOrNull { it.averageBitrate }
        ?: streams.maxByOrNull { it.averageBitrate }
        ?: throw Exception("No playable audio stream")
      best.content
    } }
  }
}
