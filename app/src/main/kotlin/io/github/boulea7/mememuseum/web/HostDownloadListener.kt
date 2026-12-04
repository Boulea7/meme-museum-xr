package io.github.boulea7.mememuseum.web

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.DownloadListener
import android.webkit.WebView
import org.json.JSONObject

/**
 * Persists the web core's host-routed downloads into
 * `Downloads/MemeMuseum` via [MediaStore.Downloads]. On minSdk 32 this needs
 * no storage permission: an app can insert and write its own Downloads rows.
 *
 * The web helper (`web/download.mjs`) sends a `data:` URL carrying the file
 * bytes plus a correlation token. After the write finishes (or fails), this
 * listener evaluates `window.__mmDownloadResult({token, ok, name, error})` so
 * the page shows its "saved" confirmation only after the bytes are on disk.
 *
 * Downloads run on a single daemon [DownloadExecutor] so the WebView/UI thread
 * is never blocked by disk I/O. [shutdown] is called when the hosting WebView
 * is disposed (see MemeMuseumWebView).
 */
class HostDownloadListener(
    private val webView: WebView,
    context: Context,
) : DownloadListener {

    private val appContext: Context = context.applicationContext
    private val executor = DownloadExecutor()

    /** Release the background worker; safe to call once at WebView teardown. */
    fun shutdown() {
        executor.shutdown()
    }

    override fun onDownloadStart(
        url: String,
        userAgent: String?,
        contentDisposition: String?,
        mimeType: String?,
        contentLength: Long,
    ) {
        val download = HostDownloadPolicy.parseDataUrl(url) ?: return
        executor.submit {
            val failure = runCatching { writeToDownloads(download) }.exceptionOrNull()
            val payload = JSONObject()
                .put("token", download.token ?: JSONObject.NULL)
                .put("ok", failure == null)
                .put("name", download.filename)
            if (failure != null) {
                payload.put("error", failure.message?.take(200) ?: "download write failed")
            }
            val js = "window.__mmDownloadResult && window.__mmDownloadResult($payload);"
            webView.post {
                runCatching { webView.evaluateJavascript(js, null) }
            }
        }
    }

    private fun writeToDownloads(download: HostDownloadPolicy.DataUrlDownload) {
        val resolver = appContext.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, download.filename)
            put(MediaStore.Downloads.MIME_TYPE, download.mime)
            put(
                MediaStore.Downloads.RELATIVE_PATH,
                Environment.DIRECTORY_DOWNLOADS + "/MemeMuseum",
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
        }
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IllegalStateException("MediaStore.Downloads insert returned null")
        try {
            val out = resolver.openOutputStream(uri, "w")
                ?: throw IllegalStateException("openOutputStream returned null")
            out.use { it.write(download.bytes) }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val done = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
                resolver.update(uri, done, null, null)
            }
        } catch (t: Throwable) {
            runCatching { resolver.delete(uri, null, null) }
            throw t
        }
    }
}
