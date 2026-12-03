package io.github.boulea7.mememuseum

import android.webkit.WebView
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.pico.spatial.ui.foundation.dsl.DefaultWindowContainer
import com.pico.spatial.ui.foundation.dsl.SpatialAppScope
import io.github.boulea7.mememuseum.platform.LaunchActivity
import io.github.boulea7.mememuseum.platform.findActivity
import io.github.boulea7.mememuseum.web.MemeMuseumWebView

/**
 * Panel geometry and back-seam contract.
 *
 * Size/distance follow GDD §10.1 (default seated scheme): seated eye height
 * 1.50 m and a fixed viewpoint 2.4 m in front of each painting (2.6 m for P6),
 * with the comfortable vertical band -20°..+25° (GDD §10.3). The host panel is
 * a 16:9 landscape planar window at 1280x720 dp — the same landscape framing
 * as the web core's canvas and close to the cloud-proven sibling windows
 * (1240x760 GazeDrop/HoloVoice, 1280x780 Buffin). The system places the
 * DefaultWindowContainer in the seated front field at its platform default
 * viewing distance (the ~2.0-2.4 m seated family); the Web core's own 3D
 * camera implements the exact GDD 1.50 m eye / 2.4 m station geometry inside
 * the panel.
 */
object MemeMuseumPanelSpec {
    const val WIDTH_DP: Int = 1280
    const val HEIGHT_DP: Int = 720
    const val SEATED_EYE_HEIGHT_M: Double = 1.50
    const val SEATED_VIEW_DISTANCE_M: Double = 2.4

    /**
     * Evaluated by the Activity for Back/Menu. The web seam returns true when
     * it consumed the gesture (top modal closed or pause menu opened); the
     * Activity finishes only when the result is not `"true"`.
     */
    const val BACK_JS: String =
        "(function(){try{return !!(window.__mmPause && window.__mmPause());}catch(e){return false;}})()"
}

/** Spatial app graph entry point consumed by [io.github.boulea7.mememuseum.platform.SpatialApplication]. */
fun mainApp(scope: SpatialAppScope) = with(scope) {
    DefaultWindowContainer {
        MemeMuseumPanel()
    }
}

@Composable
private fun MemeMuseumPanel() {
    val context = LocalContext.current
    val activity = context.findActivity() as? LaunchActivity

    MemeMuseumWebView(
        modifier = Modifier.fillMaxSize(),
        onWebViewReady = { webView: WebView? ->
            // Publish the live WebView so the Activity's back/menu handling can
            // evaluate the web pause seam; cleared on composable teardown.
            activity?.webView = webView
        },
    )
}
