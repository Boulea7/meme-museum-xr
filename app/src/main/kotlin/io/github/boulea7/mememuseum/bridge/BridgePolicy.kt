package io.github.boulea7.mememuseum.bridge

/**
 * Pure validation rules for the [MemeMuseumHostBridge] JS interface.
 *
 * The web core persists its save under the `meme-museum:` key namespace
 * (see web/config.mjs SAVE_KEY = `meme-museum:v1`). The host only accepts keys
 * in that namespace, caps every payload at 256 KiB of UTF-8 and clamps
 * haptics to 100 ms (GDD input table uses 15-40 ms cues). Keeping these rules
 * in a framework-free object lets the JVM unit tests exercise them directly.
 */
object BridgePolicy {
    const val KEY_PREFIX: String = "meme-museum:"

    /** Maximum accepted key length (the prefix `meme-museum:` itself is 12 chars). */
    const val MAX_KEY_LENGTH: Int = 128

    /** Maximum `savePut` payload size in UTF-8 bytes: 256 KiB. */
    const val MAX_PAYLOAD_BYTES: Int = 256 * 1024

    /** Maximum `vibrate` duration in milliseconds. */
    const val MAX_VIBRATE_MS: Long = 100L

    /**
     * Keys are a restricted subset: start with an ASCII letter/digit, then
     * letters/digits/`:`/`_`/`.`/`-`. The fixed prefix already constrains the
     * namespace; the charset rule keeps SharedPreferences keys and any future
     * file-backed store free of path separators or control characters.
     */
    private val KEY_RE = Regex("^[A-Za-z0-9][A-Za-z0-9:._-]{0,127}$")

    fun isAllowedKey(key: String?): Boolean {
        if (key.isNullOrEmpty() || key.length > MAX_KEY_LENGTH) return false
        if (!key.startsWith(KEY_PREFIX)) return false
        return KEY_RE.matches(key)
    }

    fun payloadUtf8Bytes(json: String): Int = json.toByteArray(Charsets.UTF_8).size

    fun isPayloadAllowed(json: String?): Boolean {
        if (json == null) return false
        return payloadUtf8Bytes(json) <= MAX_PAYLOAD_BYTES
    }

    /** Clamp a requested vibration duration into `[0, MAX_VIBRATE_MS]`. */
    fun clampVibrateMs(ms: Long): Long = ms.coerceIn(0L, MAX_VIBRATE_MS)

    /**
     * Normalize an Android locale tag to one of the two shipped web locales.
     * The web core defaults to Simplified Chinese; any `zh*` system locale maps
     * to `zh-CN`, any `en*` to `en-US`, and anything else falls back to `zh-CN`.
     */
    fun normalizeLocaleTag(rawTag: String?): String {
        val tag = rawTag?.trim().orEmpty().lowercase()
        return when {
            tag.startsWith("zh") -> "zh-CN"
            tag.startsWith("en") -> "en-US"
            else -> "zh-CN"
        }
    }
}

/** Synchronous key-value store implemented by SharedPreferences in production. */
interface KeyValueStore {
    fun get(key: String): String?

    /**
     * Store [value]. The bridge uses an empty value as the deletion convention
     * (the JS bridge has no separate remove call), so implementations remove
     * the key when [value] is empty.
     */
    fun put(key: String, value: String)
}

/** Haptic driver; implementations are responsible for the system vibrator. */
interface HapticDriver {
    fun vibrate(durationMs: Long)
}

/** Supplies the current system locale as a BCP-47-ish tag. */
interface LocaleProvider {
    fun currentLocaleTag(): String
}
