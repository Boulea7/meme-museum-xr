package io.github.boulea7.mememuseum.web

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64

/**
 * Tests for the host download data-URL protocol and filename sanitization
 * used by [HostDownloadListener]. No Android framework calls are involved.
 */
class HostDownloadPolicyTest {

    private fun dataUrl(
        mime: String = "application/json",
        filename: String = "meme-museum-save.json",
        token: String = "mmdl-1",
        bytes: ByteArray = """{"schemaVersion":1}""".toByteArray(),
    ): String {
        val b64 = Base64.getEncoder().encodeToString(bytes)
        return "data:$mime;filename=${java.net.URLEncoder.encode(filename, "UTF-8")};" +
            "mmtoken=$token;base64,$b64"
    }

    @Test
    fun parsesBase64DataUrlWithFilenameAndToken() {
        val payload = """{"schemaVersion":1,"language":"zh-CN"}""".toByteArray()
        val dl = HostDownloadPolicy.parseDataUrl(dataUrl(bytes = payload))!!
        assertEquals("application/json", dl.mime)
        assertEquals("meme-museum-save.json", dl.filename)
        assertEquals("mmdl-1", dl.token)
        assertArrayEquals(payload, dl.bytes)
    }

    @Test
    fun parsesPngShareCardDataUrl() {
        val png = ByteArray(64) { it.toByte() }
        val url = dataUrl(
            mime = "image/png",
            filename = "meme-museum-restorer-share.png",
            token = "mmdl-2",
            bytes = png,
        )
        val dl = HostDownloadPolicy.parseDataUrl(url)!!
        assertEquals("image/png", dl.mime)
        assertEquals("meme-museum-restorer-share.png", dl.filename)
        assertArrayEquals(png, dl.bytes)
    }

    @Test
    fun rejectsNonDataUrlsAndMalformedPayloads() {
        assertNull(HostDownloadPolicy.parseDataUrl("blob:https://appassets.androidplatform.net/abc"))
        assertNull(HostDownloadPolicy.parseDataUrl("https://appassets.androidplatform.net/index.html"))
        assertNull(HostDownloadPolicy.parseDataUrl(null))
        assertNull(HostDownloadPolicy.parseDataUrl("data:application/json;base64,!!!not-base64!!!"))
        assertNull(HostDownloadPolicy.parseDataUrl("data:application/json;base64,"))
    }

    @Test
    fun sanitizesPathTraversalAndIllegalCharacters() {
        assertEquals(
            "meme-museum-save.json",
            HostDownloadPolicy.sanitizeFileName("../../etc/meme-museum-save.json", "application/json"),
        )
        val safe = HostDownloadPolicy.sanitizeFileName("a/b\\c:d*e?.png", "image/png")
        assertTrue(safe.contains('/').not())
        assertTrue(safe.contains('\\').not())
        assertTrue(safe.contains(':').not())
        assertTrue(safe.endsWith(".png"))
    }

    @Test
    fun guaranteesAnExtensionMatchingTheMime() {
        assertEquals("meme-museum-download.json", HostDownloadPolicy.sanitizeFileName("meme-museum-download", "application/json"))
        assertEquals("share.png", HostDownloadPolicy.sanitizeFileName("share", "image/png"))
        assertEquals("meme-museum-download.bin", HostDownloadPolicy.sanitizeFileName(null, "application/octet-stream"))
    }
}
