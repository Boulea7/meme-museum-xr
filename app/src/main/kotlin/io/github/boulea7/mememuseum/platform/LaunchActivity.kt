package io.github.boulea7.mememuseum.platform

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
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
 */
class LaunchActivity : SpatialLaunchActivity() {

    /** Live panel WebView, published by the Compose host; null before/after. */
    @Volatile
    var webView: WebView? = null

    private var backCallback: OnBackInvokedCallback? = null

    /** Coalesces the two platform back paths so one gesture cannot toggle pause twice. */
    @Volatile
    private var lastBackDispatchAt: Long = 0L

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
        // PICO controller Menu and standard gamepad Start map to the web pause menu.
        if (event?.action == KeyEvent.ACTION_DOWN &&
            (keyCode == KeyEvent.KEYCODE_MENU || keyCode == KeyEvent.KEYCODE_BUTTON_START)
        ) {
            dispatchBackToWeb()
            return true
        }
        return super.onKeyDown(keyCode, event)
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
        webView = null
        super.onDestroy()
    }

    private companion object {
        const val BACK_DISPATCH_COALESCE_MS: Long = 250L
    }
}

/** Unwraps ContextWrapper chains to find the hosting Activity (Compose LocalContext). */
internal tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
