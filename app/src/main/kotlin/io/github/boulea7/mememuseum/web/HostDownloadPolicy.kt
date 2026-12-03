package io.github.boulea7.mememuseum.web

import java.net.URLDecoder
import java.util.Base64

/**
 * Pure parsing/sanitization for the host-routed file downloads emitted by the
 * web core. Inside the Android WebView the classic `blob:` anchor download
 * cannot be read by a [android.webkit.DownloadListener] (blob URLs are
 * renderer-internal), so `web/download.mjs` encodes each file as a data URL
 * with metadata in the header:
 *
 *   `data:<mime>;filename=<url-encoded name>;mmtoken=<token>;base64,<bytes>`
 *
 * This object has no Android framework dependency so the boundary parsing and
 * filename sanitization are covered by JVM unit tests.
 */
object HostDownloadPolicy {

    data class DataUrlDownload(
        val mime: String,
        val filename: String,
        val token: String?,
        val bytes: ByteArray,
    ) {
        // ByteArray equality is identity; provide value semantics for tests/logs.
        override fun equals(other: Any?): Boolean {
            if (this === other) return true
            if (other !is DataUrlDownload) return false
            return mime == other.mime && filename == other.filename &&
                token == other.token && bytes.contentEquals(other.bytes)
        }

        override fun hashCode(): Int {
            var result = mime.hashCode()
            result = 31 * result + filename.hashCode()
            result = 31 * result + (token?.hashCode() ?: 0)
            result = 31 * result + bytes.contentHashCode()
            return result
        }
    }

    fun parseDataUrl(url: String?): DataUrlDownload? {
        if (url == null || !url.startsWith("data:")) return null
        val comma = url.indexOf(',')
        // "data:" is 5 chars; a valid header needs at least one media-type char.
        if (comma <= 5) return null
        val header = url.substring(5, comma)
        val payload = url.substring(comma + 1)
        val parts = header.split(';').map { it.trim() }.filter { it.isNotEmpty() }
        val mime = parts.firstOrNull()?.takeIf { it.contains('/') } ?: "application/octet-stream"

        var filename: String? = null
        var token: String? = null
        var base64 = false
        for (part in parts.drop(1)) {
            when {
                part.equals("base64", ignoreCase = true) -> base64 = true
                part.startsWith("filename=", ignoreCase = true) ->
                    filename = decodeParam(part.substringAfter('='))
                part.startsWith("mmtoken=", ignoreCase = true) ->
                    token = decodeParam(part.substringAfter('='))
            }
        }

        val bytes = try {
            if (base64) {
                Base64.getDecoder().decode(payload)
            } else {
                URLDecoder.decode(payload, "UTF-8").toByteArray(Charsets.UTF_8)
            }
        } catch (_: IllegalArgumentException) {
            return null
        }
        if (bytes.isEmpty()) return null
        return DataUrlDownload(mime, sanitizeFileName(filename, mime), token, bytes)
    }

    private fun decodeParam(value: String): String = try {
        URLDecoder.decode(value, "UTF-8")
    } catch (_: Exception) {
        value
    }

    /**
     * Turn the web-provided download name into a safe MediaStore display name:
     * strip path components and control/illegal characters, and guarantee an
     * extension matching the MIME type.
     */
    fun sanitizeFileName(name: String?, mime: String): String {
        val fallbackExt = when {
            mime.startsWith("image/png", ignoreCase = true) -> "png"
            mime.startsWith("image/jpeg", ignoreCase = true) -> "jpg"
            mime.contains("json", ignoreCase = true) -> "json"
            mime.startsWith("text/", ignoreCase = true) -> "txt"
            else -> "bin"
        }
        var base = (name ?: "").trim()
        base = base.substringAfterLast('/').substringAfterLast('\\')
        base = base.replace(Regex("[\\x00-\\x1f]"), "")
        base = base.replace(Regex("[<>:\"|?*]"), "_").trim('.', ' ')
        if (base.isEmpty()) base = "meme-museum-download"

        val dot = base.lastIndexOf('.')
        val hasExtension = dot in 1..base.length - 2 && base.substring(dot + 1).length in 1..5
        if (!hasExtension) base = "$base.$fallbackExt"

        if (base.length > 120) {
            val ext = base.substringAfterLast('.', fallbackExt)
            val stem = base.substringBeforeLast('.').take(110).trimEnd('.', ' ')
            base = "$stem.$ext"
        }
        return base
    }
}
