package io.github.boulea7.mememuseum.platform

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import io.github.boulea7.mememuseum.MemeMuseumPanelSpec
import com.pico.spatial.ui.platform.stub.SpatialLaunchActivity

/**
 * Spatial entry Activity. Back (PICO controller B / system back, via the
 * Android 13+ OnBackInvoked dispatcher and the API 32 `onBackPressed` path) and
 * the controller Menu / gamepad Start key are routed into the web core's
 * pause/back seam (`window.__mmPause()`). The web decides whether the gesture
 * was consumed (close a modal or open the pause menu); only when it reports
 * "nothing to do" (title screen) does the Activity finish.
 *
 * Lifecycle: PICO Home / window switching pauses the Activity. Because the
 * SpatialVisibleWebView deliberately forces its window-visibility callbacks to
 * VISIBLE (PICO OS 6 DecorView quirk), the WebView's own `visibilitychange`
 * never fires; this Activity therefore forwards the host-level background /
 * foreground contract to the web core (`meme-background` / `meme-foreground`,
 * see web/lifecycle.mjs) and pauses/resumes WebView timers.
 *
 * File import: the WebView's `WebChromeClient.onShowFileChooser` delegates to
 * [launchFileChooser], which starts the system document picker and returns the
 * selected JSON `Uri[]` through the standard [ValueCallback].
 */
class LaunchActivity : SpatialLaunchActivity() {

    /** Live panel WebView, published by the Compose host; null before/after. */
    @Volatile
    var webView: WebView? = null

    private var backCallback: OnBackInvokedCallback? = null

    /** Coalesces the two platform back paths so one gesture cannot toggle pause twice. */
    @Volatile
    private var lastBackDispatchAt: Long = 0L

    /** Pending WebView file-chooser callback, completed by [onActivityResult]. */
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val callback = OnBackInvokedCallback { dispatchBackToWeb() }
            backCallback = callback
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                callback,
            )
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // API 32 path (OnBackInvokedDispatcher is API 33+). On API 33+ the
        // registered OnBackInvokedCallback owns back and this is not invoked.
        dispatchBackToWeb()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        // PICO controller Menu and standard gamepad Start map to the web pause
        // menu. Only the first press counts: holding the key streams repeat
        // ACTION_DOWN events (repeatCount > 0) which must not toggle pause.
        if (event?.action == KeyEvent.ACTION_DOWN &&
            event.repeatCount == 0 &&
            (keyCode == KeyEvent.KEYCODE_MENU || keyCode == KeyEvent.KEYCODE_BUTTON_START)
        ) {
            dispatchBackToWeb()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onPause() {
        val wv = webView
        if (wv != null) {
            // Tell the web core first so its background handler can suspend
            // AudioContext and persist before timers are paused.
            wv.evaluateJavascript("window.dispatchEvent(new Event('meme-background'))", null)
            runCatching { wv.onPause() }
            runCatching { wv.pauseTimers() }
        }
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        val wv = webView
        if (wv != null) {
            // Resume WebView timers first, then let the web foreground handler
            // restore the AudioContext (mediaPlaybackRequiresUserGesture=false).
            runCatching { wv.onResume() }
            runCatching { wv.resumeTimers() }
            wv.evaluateJavascript("window.dispatchEvent(new Event('meme-foreground'))", null)
        }
    }

    /**
     * Start the system file picker for a WebView `<input type="file">`
     * (the settings "Import save" JSON input). Returns false when no picker
     * can be launched; the caller's WebChromeClient then cancels the chooser.
     */
    fun launchFileChooser(
        callback: ValueCallback<Array<Uri>>,
        params: WebChromeClient.FileChooserParams,
    ): Boolean {
        val intent = runCatching { params.createIntent() }.getOrNull() ?: return false
        return try {
            // A previous chooser still pending must be cancelled before reuse.
            fileChooserCallback?.onReceiveValue(null)
            fileChooserCallback = callback
            @Suppress("DEPRECATION")
            startActivityForResult(intent, FILE_CHOOSER_REQUEST_CODE)
            true
        } catch (_: Throwable) {
            fileChooserCallback = null
            runCatching { callback.onReceiveValue(null) }
            false
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != FILE_CHOOSER_REQUEST_CODE) return
        val callback = fileChooserCallback
        fileChooserCallback = null
        if (callback == null) return
        val uris = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
        callback.onReceiveValue(uris)
    }

    private fun dispatchBackToWeb() {
        val now = System.currentTimeMillis()
        if (now - lastBackDispatchAt < BACK_DISPATCH_COALESCE_MS) return
        lastBackDispatchAt = now

        val wv = webView
        if (wv == null) {
            finish()
            return
        }
        wv.evaluateJavascript(MemeMuseumPanelSpec.BACK_JS) { result ->
            // evaluateJavascript JSON-encodes the JS return: true -> "true".
            if (result != "true") {
                runOnUiThread { finish() }
            }
        }
    }

    override fun onDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val callback = backCallback
            if (callback != null) {
                try {
                    onBackInvokedDispatcher.unregisterOnBackInvokedCallback(callback)
                } catch (_: Throwable) {
                    // Dispatcher may already be detached.
                }
            }
            backCallback = null
        }
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = null
        webView = null
        super.onDestroy()
    }

    private companion object {
        const val BACK_DISPATCH_COALESCE_MS: Long = 250L
        const val FILE_CHOOSER_REQUEST_CODE: Int = 0x51
    }
}

/** Unwraps ContextWrapper chains to find the hosting Activity (Compose LocalContext). */
internal tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
