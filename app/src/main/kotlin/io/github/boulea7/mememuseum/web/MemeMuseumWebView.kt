package io.github.boulea7.mememuseum.web

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import com.pico.spatial.ui.platform.LocalHandControllerHaptic
import io.github.boulea7.mememuseum.bridge.MemeMuseumHostBridge
import io.github.boulea7.mememuseum.bridge.SharedPreferencesKeyValueStore
import io.github.boulea7.mememuseum.bridge.SpatialControllerHapticDriver
import io.github.boulea7.mememuseum.bridge.SystemLocaleProvider
import io.github.boulea7.mememuseum.bridge.SystemVibratorHapticDriver
import io.github.boulea7.mememuseum.platform.LaunchActivity
import io.github.boulea7.mememuseum.platform.findActivity

/** Virtual origin served by [WebViewAssetLoader]; the bundled web core lives at its root. */
const val ASSET_HOST: String = "appassets.androidplatform.net"
const val INDEX_URL: String = "https://$ASSET_HOST/index.html"

/**
 * WebView subclass that keeps Chromium visibility active inside PICO OS 6
 * `SpatialLaunchActivity`, whose host DecorView reports `View.INVISIBLE` even
 * while the Spatial Compose surface is visible in 3D space (pattern verified
 * in the local Buffin Spatial WebView guidance build).
 */
private class SpatialVisibleWebView(context: Context) : WebView(context) {
    override fun getWindowVisibility(): Int = View.VISIBLE

    override fun isShown(): Boolean = visibility == View.VISIBLE

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(View.VISIBLE)
    }

    override fun dispatchWindowVisibilityChanged(visibility: Int) {
        super.dispatchWindowVisibilityChanged(View.VISIBLE)
    }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        super.onVisibilityChanged(changedView, View.VISIBLE)
    }

    override fun onVisibilityAggregated(isVisible: Boolean) {
        super.onVisibilityAggregated(true)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        ensureSpatialVisible()
    }

    override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) {
        super.onSizeChanged(w, h, ow, oh)
        if (w > 0 && h > 0) ensureSpatialVisible()
    }

    private fun ensureSpatialVisible() {
        try {
            onResume()
            resumeTimers()
            invalidate()
        } catch (_: Throwable) {
            // Chromium AwContents may still be initializing; the next attach/size callback retries.
        }
    }
}

/**
 * Hosts the offline Meme Museum web core inside the Spatial Compose panel.
 *
 * Loading model: `WebViewAssetLoader` maps `https://appassets.androidplatform.net/`
 * to the merged APK assets root (the Gradle `syncWebAssets` task copies `web/`
 * there at build time). `file://` and content access are disabled, multiple
 * windows are disabled, and [WebViewClient.shouldOverrideUrlLoading] ignores
 * every navigation outside the single asset origin. The `MemeMuseumHost` JS
 * bridge exposes only locale read, namespaced KV save and capped vibration.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun MemeMuseumWebView(
    modifier: Modifier = Modifier,
    onWebViewReady: (WebView?) -> Unit = {},
) {
    val context = LocalContext.current
    // The hosting LaunchActivity owns the file-chooser Activity result and the
    // lifecycle forwarding; null in previews where the context is not an Activity.
    val activity = remember(context) { context.findActivity() as? LaunchActivity }
    val assetLoader = remember(context) {
        // Root path handler: https://appassets.androidplatform.net/index.html
        // maps to assets/index.html (PathMatcher strips the leading "/").
        WebViewAssetLoader.Builder()
            .setDomain(ASSET_HOST)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(context))
            .build()
    }
    // PICO OS 6 controller LRA haptics (LocalHandControllerHaptic); the system
    // Vibrator driver is the fallback and the manifest declares VIBRATE for it.
    val controllerHaptic = LocalHandControllerHaptic.current
    val bridge = remember(context, controllerHaptic) {
        MemeMuseumHostBridge(
            store = SharedPreferencesKeyValueStore(context),
            haptics = SpatialControllerHapticDriver(
                platformHaptic = controllerHaptic,
                fallback = SystemVibratorHapticDriver(context),
            ),
            locale = SystemLocaleProvider(context),
        )
    }

    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var downloadListenerRef by remember { mutableStateOf<HostDownloadListener?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            val view = webViewRef
            onWebViewReady(null)
            // Stop the single download worker before/with the WebView teardown so
            // a recomposition/recreation cannot leak an idle daemon thread.
            runCatching { downloadListenerRef?.shutdown() }
            downloadListenerRef = null
            if (view != null) {
                try {
                    view.stopLoading()
                    view.removeJavascriptInterface("MemeMuseumHost")
                    (view.parent as? ViewGroup)?.removeView(view)
                    view.destroy()
                } catch (_: Throwable) {
                    // Teardown can race compositor release; nothing to recover.
                }
            }
            webViewRef = null
        }
    }

    AndroidView(
        modifier = modifier,
        factory = { viewContext ->
            SpatialVisibleWebView(viewContext).apply {
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
                // Warm museum cream matches web/config.mjs PALETTE.wall so the
                // first paint before CSS arrives is not a white flash.
                setBackgroundColor(Color.parseColor("#F6F1E7"))
                setLayerType(View.LAYER_TYPE_HARDWARE, null)
                onResume()
                resumeTimers()

                settings.apply {
                    javaScriptEnabled = true
                    domStorageEnabled = true
                    // No pop-up / multiple-window support.
                    setSupportMultipleWindows(false)
                    // Offline-only host: never expose file/content providers.
                    allowFileAccess = false
                    allowContentAccess = false
                    allowFileAccessFromFileURLs = false
                    allowUniversalAccessFromFileURLs = false
                    javaScriptCanOpenWindowsAutomatically = false
                    // Responsive web core uses its width=device-width viewport.
                    useWideViewPort = true
                    loadWithOverviewMode = true
                    setSupportZoom(false)
                    builtInZoomControls = false
                    displayZoomControls = false
                    // Every subresource is same-origin bundled assets; block mixed content.
                    mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    mediaPlaybackRequiresUserGesture = false
                    cacheMode = WebSettings.LOAD_DEFAULT
                }

                addJavascriptInterface(bridge, "MemeMuseumHost")

                webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(
                        view: WebView,
                        request: WebResourceRequest,
                    ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

                    override fun shouldOverrideUrlLoading(
                        view: WebView,
                        request: WebResourceRequest,
                    ): Boolean {
                        val uri = request.url
                        val isBundledOrigin = uri.scheme == "https" && uri.host == ASSET_HOST
                        if (isBundledOrigin) {
                            // Let the WebView continue; shouldInterceptRequest serves
                            // the bundled file from assets.
                            return false
                        }
                        // External / other-scheme navigation: intercept and ignore
                        // (no browser, no file://, no intent to another app).
                        return true
                    }
                }

                // File import: the settings "Import save" <input type=file>
                // needs a WebChromeClient; the Activity launches the system
                // document picker and returns the selected JSON Uri[].
                webChromeClient = object : WebChromeClient() {
                    override fun onShowFileChooser(
                        view: WebView?,
                        filePathCallback: ValueCallback<Array<Uri>>?,
                        fileChooserParams: FileChooserParams?,
                    ): Boolean {
                        val callback = filePathCallback ?: return false
                        val params = fileChooserParams ?: return false
                        val hostActivity = activity ?: return false
                        return hostActivity.launchFileChooser(callback, params)
                    }
                }

                // File export / share-card save: the web core routes host
                // downloads as data: URLs; the listener writes them to
                // MediaStore.Downloads/MemeMuseum and reports back to the page.
                HostDownloadListener(this, viewContext).also { listener ->
                    setDownloadListener(listener)
                    downloadListenerRef = listener
                }

                loadUrl(INDEX_URL)
                webViewRef = this
                onWebViewReady(this)
            }
        },
    )
}
