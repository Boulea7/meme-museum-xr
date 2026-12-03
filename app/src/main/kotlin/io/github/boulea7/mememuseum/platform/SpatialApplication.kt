package io.github.boulea7.mememuseum.platform

import android.app.Application
import com.pico.spatial.ui.foundation.dsl.launch
import io.github.boulea7.mememuseum.mainApp

/**
 * Application entry for the Meme Museum Spatial host. The PICO Spatial SDK
 * `launch` wires [mainApp] into the default planar window container declared
 * by the LaunchActivity manifest metadata (1280x720 dp, planar).
 */
class SpatialApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        launch(::mainApp)
    }
}
