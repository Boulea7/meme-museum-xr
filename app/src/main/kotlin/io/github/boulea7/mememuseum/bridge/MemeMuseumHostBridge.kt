package io.github.boulea7.mememuseum.bridge

import android.webkit.JavascriptInterface

/**
 * Minimal, safe JS bridge injected as `window.MemeMuseumHost` into the bundled
 * WebView. The web side feature-detects this object and uses it for persistence
 * and haptics; when the bridge is absent it falls back to localStorage.
 *
 * The surface is intentionally limited to four methods. There is deliberately
 * no `openXR` here: the immersive WebXR puzzle layer is not shipped yet and the
 * web core keeps its XR entry hidden unless a real host XR seam exists.
 *
 * All methods are invoked on a WebView binder thread, so the injected
 * [KeyValueStore] must be thread-safe (SharedPreferences is).
 */
class MemeMuseumHostBridge(
    private val store: KeyValueStore,
    private val haptics: HapticDriver,
    private val locale: LocaleProvider,
) {

    /** Current host locale normalized to `zh-CN` or `en-US`. */
    @JavascriptInterface
    fun getLocale(): String = BridgePolicy.normalizeLocaleTag(locale.currentLocaleTag())

    /**
     * Read a namespaced save payload. Returns the stored JSON string, or `null`
     * when the key is unknown/rejected. JS receives `null` for missing values.
     */
    @JavascriptInterface
    fun saveGet(key: String?): String? {
        if (!BridgePolicy.isAllowedKey(key)) return null
        return runCatching { store.get(key!!) }.getOrNull()
    }

    /**
     * Write a namespaced save payload. Keys must carry the `meme-museum:` prefix
     * and payloads must be at most 256 KiB UTF-8. An empty [json] deletes the
     * key (used by the web "clear progress" action). Returns `true` only when
     * the write was accepted and dispatched.
     */
    @JavascriptInterface
    fun savePut(key: String?, json: String?): Boolean {
        if (!BridgePolicy.isAllowedKey(key)) return false
        if (!BridgePolicy.isPayloadAllowed(json)) return false
        return runCatching {
            store.put(key!!, json!!)
            true
        }.getOrDefault(false)
    }

    /**
     * Fire a short haptic cue. The requested duration is clamped to 0..100 ms
     * by [BridgePolicy]; the web game only requests 15-40 ms cues.
     */
    @JavascriptInterface
    fun vibrate(ms: Long) {
        val clamped = BridgePolicy.clampVibrateMs(ms)
        runCatching { haptics.vibrate(clamped) }
    }
}
