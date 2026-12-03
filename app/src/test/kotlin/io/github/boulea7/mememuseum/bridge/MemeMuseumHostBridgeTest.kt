package io.github.boulea7.mememuseum.bridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * JVM unit tests for the host JS bridge contract: key namespace/charset
 * validation, the 256 KiB UTF-8 payload cap, the 100 ms vibrate clamp and
 * the injected store/haptic/locale wiring. No Android framework calls are
 * made: storage and haptics are fakes behind the bridge interfaces.
 */
class MemeMuseumHostBridgeTest {

    private class FakeStore : KeyValueStore {
        val map = mutableMapOf<String, String>()
        var throwOnPut = false
        var throwOnGet = false

        override fun get(key: String): String? {
            if (throwOnGet) throw RuntimeException("store read failure")
            return map[key]
        }

        override fun put(key: String, value: String) {
            if (throwOnPut) throw RuntimeException("store write failure")
            if (value.isEmpty()) map.remove(key) else map[key] = value
        }
    }

    private class FakeHaptics : HapticDriver {
        val calls = mutableListOf<Long>()
        override fun vibrate(durationMs: Long) {
            calls.add(durationMs)
        }
    }

    private class FakeLocale(private val tag: String) : LocaleProvider {
        override fun currentLocaleTag(): String = tag
    }

    private data class Fixture(
        val host: MemeMuseumHostBridge,
        val store: FakeStore,
        val haptics: FakeHaptics,
    )

    private fun newFixture(
        store: FakeStore = FakeStore(),
        haptics: FakeHaptics = FakeHaptics(),
        localeTag: String = "zh-CN",
    ): Fixture = Fixture(
        host = MemeMuseumHostBridge(store, haptics, FakeLocale(localeTag)),
        store = store,
        haptics = haptics,
    )

    // --- key validation -----------------------------------------------------

    @Test
    fun acceptsTheGameSaveKeyAndCorruptBackupKeys() {
        assertTrue(BridgePolicy.isAllowedKey("meme-museum:v1"))
        assertTrue(BridgePolicy.isAllowedKey("meme-museum:v1:corrupt-2026-12-04T05-00-00-000Z"))
        assertTrue(BridgePolicy.isAllowedKey("meme-museum:corrupt-backup"))
    }

    @Test
    fun rejectsKeysOutsideTheFixedPrefix() {
        assertFalse(BridgePolicy.isAllowedKey("other-app:v1"))
        assertFalse(BridgePolicy.isAllowedKey("meme-museum")) // missing the colon prefix
        assertFalse(BridgePolicy.isAllowedKey("Meme-Museum:v1")) // case-sensitive namespace
        assertFalse(BridgePolicy.isAllowedKey(""))
        assertFalse(BridgePolicy.isAllowedKey(null))
    }

    @Test
    fun rejectsPathSeparatorsAndOverlongKeys() {
        assertFalse(BridgePolicy.isAllowedKey("meme-museum:../../etc/passwd"))
        assertFalse(BridgePolicy.isAllowedKey("meme-museum:v1/extra"))
        // KEY_PREFIX "meme-museum:" is 12 chars. MAX_KEY_LENGTH = 128 and the
        // regex allows at most 127 chars after the first, so the exact upper
        // bound is prefix + 116 trailing 'a' (12 + 116 = 128).
        val atMaxLength = "meme-museum:" + "a".repeat(116) // 128 chars
        assertTrue(BridgePolicy.isAllowedKey(atMaxLength))
        val oneTooLong = "meme-museum:" + "a".repeat(117) // 129 chars
        assertFalse(BridgePolicy.isAllowedKey(oneTooLong))
    }

    // --- payload size cap ---------------------------------------------------

    @Test
    fun acceptsPayloadAtExactly256KiBAndRejectsOneByteMore() {
        val atLimit = "a".repeat(BridgePolicy.MAX_PAYLOAD_BYTES)
        assertTrue(BridgePolicy.isPayloadAllowed(atLimit))
        val overLimit = "a".repeat(BridgePolicy.MAX_PAYLOAD_BYTES + 1)
        assertFalse(BridgePolicy.isPayloadAllowed(overLimit))
        assertFalse(BridgePolicy.isPayloadAllowed(null))
    }

    @Test
    fun countsUtf8BytesSoMultibytePayloadsAreCappedByBytesNotChars() {
        // Each Chinese character is 3 UTF-8 bytes: 90_000 chars = 270_000 bytes > 256 KiB.
        val multibyteOver = "中".repeat(90_000)
        assertEquals(270_000, BridgePolicy.payloadUtf8Bytes(multibyteOver))
        assertFalse(BridgePolicy.isPayloadAllowed(multibyteOver))

        val multibyteOk = "中".repeat(80_000) // 240_000 bytes
        assertTrue(BridgePolicy.isPayloadAllowed(multibyteOk))
    }

    // --- vibrate clamp ------------------------------------------------------

    @Test
    fun clampsVibrateDurationToZeroAnd100Ms() {
        assertEquals(100L, BridgePolicy.clampVibrateMs(500))
        assertEquals(100L, BridgePolicy.clampVibrateMs(100))
        assertEquals(40L, BridgePolicy.clampVibrateMs(40))
        assertEquals(0L, BridgePolicy.clampVibrateMs(0))
        assertEquals(0L, BridgePolicy.clampVibrateMs(-12))
        assertEquals(100L, BridgePolicy.clampVibrateMs(Long.MAX_VALUE))
    }

    // --- locale normalization ----------------------------------------------

    @Test
    fun normalizesLocaleTagsToTheTwoShippedWebLocales() {
        assertEquals("zh-CN", BridgePolicy.normalizeLocaleTag("zh-CN"))
        assertEquals("zh-CN", BridgePolicy.normalizeLocaleTag("zh-TW"))
        assertEquals("zh-CN", BridgePolicy.normalizeLocaleTag("zh"))
        assertEquals("en-US", BridgePolicy.normalizeLocaleTag("en-US"))
        assertEquals("en-US", BridgePolicy.normalizeLocaleTag("en"))
        assertEquals("zh-CN", BridgePolicy.normalizeLocaleTag("fr-FR"))
        assertEquals("zh-CN", BridgePolicy.normalizeLocaleTag(null))
        assertEquals("zh-CN", BridgePolicy.normalizeLocaleTag("   "))
    }

    // --- bridge wiring ------------------------------------------------------

    @Test
    fun savePutThenSaveGetRoundTripsTheSaveJson() {
        val fixture = newFixture()
        val json = """{"schemaVersion":1,"language":"zh-CN"}"""
        assertTrue(fixture.host.savePut("meme-museum:v1", json))
        assertEquals(json, fixture.store.map["meme-museum:v1"])
        assertEquals(json, fixture.host.saveGet("meme-museum:v1"))
    }

    @Test
    fun saveGetRejectsUnsafeKeysWithoutTouchingTheStore() {
        val fixture = newFixture()
        assertNull(fixture.host.saveGet("../secret"))
        assertNull(fixture.host.saveGet("other:key"))
        assertTrue(fixture.store.map.isEmpty())
    }

    @Test
    fun savePutRejectsOversizedAndBadKeysAndDoesNotWrite() {
        val fixture = newFixture()
        val big = "x".repeat(BridgePolicy.MAX_PAYLOAD_BYTES + 1)
        assertFalse(fixture.host.savePut("meme-museum:v1", big))
        assertFalse(fixture.host.savePut("other:v1", "{}"))
        assertTrue(fixture.store.map.isEmpty())
    }

    @Test
    fun emptyPayloadDeletesTheKey() {
        val fixture = newFixture()
        fixture.host.savePut("meme-museum:v1", """{"schemaVersion":1}""")
        assertEquals(1, fixture.store.map.size)
        assertTrue(fixture.host.savePut("meme-museum:v1", ""))
        assertNull(fixture.host.saveGet("meme-museum:v1"))
        assertTrue(fixture.store.map.isEmpty())
    }

    @Test
    fun vibratePassesClampedDurationToDriver() {
        val fixture = newFixture()
        fixture.host.vibrate(20)
        fixture.host.vibrate(150)
        fixture.host.vibrate(-5)
        assertEquals(listOf(20L, 100L, 0L), fixture.haptics.calls)
    }

    @Test
    fun getLocaleReturnsNormalizedHostLocale() {
        val english = newFixture(localeTag = "en-US")
        assertEquals("en-US", english.host.getLocale())
        val fallback = newFixture(localeTag = "ja-JP")
        assertEquals("zh-CN", fallback.host.getLocale())
    }

    @Test
    fun storageFailuresAreReportedAsFalseOrNullInsteadOfThrowing() {
        val failingStore = FakeStore().apply { throwOnPut = true; throwOnGet = true }
        val failingHost = MemeMuseumHostBridge(failingStore, FakeHaptics(), FakeLocale("zh-CN"))
        assertFalse(failingHost.savePut("meme-museum:v1", "{}"))
        assertNull(failingHost.saveGet("meme-museum:v1"))

        // Haptic failures are swallowed inside the bridge as well.
        val throwingHaptics = object : HapticDriver {
            override fun vibrate(durationMs: Long) = throw RuntimeException("no vibrator")
        }
        val safeHost = MemeMuseumHostBridge(FakeStore(), throwingHaptics, FakeLocale("zh-CN"))
        safeHost.vibrate(20) // must not propagate
    }
}
