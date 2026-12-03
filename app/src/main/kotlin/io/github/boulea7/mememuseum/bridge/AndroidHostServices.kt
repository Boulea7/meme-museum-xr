package io.github.boulea7.mememuseum.bridge

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import java.util.Locale

/**
 * SharedPreferences-backed [KeyValueStore]. The file is app-private
 * (`MODE_PRIVATE`); saves never leave the device and no network permission is
 * requested. `apply()` is asynchronous but the in-memory cache makes
 * subsequent synchronous `getString` reads observe the write.
 */
class SharedPreferencesKeyValueStore(context: Context) : KeyValueStore {
    private val prefs = context.applicationContext
        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override fun get(key: String): String? = prefs.getString(key, null)

    override fun put(key: String, value: String) {
        val editor = prefs.edit()
        if (value.isEmpty()) {
            editor.remove(key)
        } else {
            editor.putString(key, value)
        }
        editor.apply()
    }

    companion object {
        const val PREFS_NAME: String = "meme_museum_host_saves"
    }
}

/**
 * [HapticDriver] over the system vibrator. minSdk 32 means the
 * [VibrationEffect] API is always available; the VibratorManager lookup is
 * used on API 31+ and the legacy service otherwise. Devices without a vibrator
 * are a silent no-op.
 */
class SystemVibratorHapticDriver(context: Context) : HapticDriver {
    private val vibrator: Vibrator? = run {
        val appContext = context.applicationContext
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            appContext.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            appContext.getSystemService(Vibrator::class.java)
        }
    }

    override fun vibrate(durationMs: Long) {
        val v = vibrator ?: return
        if (!v.hasVibrator()) return
        val ms = durationMs.coerceAtLeast(1L)
        v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
    }
}

/** Reads the system locale (first configured locale on API 24+). */
class SystemLocaleProvider(context: Context) : LocaleProvider {
    private val appContext = context.applicationContext

    override fun currentLocaleTag(): String {
        val locale: Locale? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            appContext.resources.configuration.locales[0]
        } else {
            @Suppress("DEPRECATION")
            appContext.resources.configuration.locale
        }
        return locale?.toLanguageTag() ?: ""
    }
}
