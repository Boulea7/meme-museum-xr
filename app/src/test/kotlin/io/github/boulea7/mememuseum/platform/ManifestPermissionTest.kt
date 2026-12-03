package io.github.boulea7.mememuseum.platform

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Guards the Android manifest wiring that pure bridge/fake tests cannot see:
 * the VIBRATE permission required by the host haptic path must be declared,
 * and the offline red line (no INTERNET permission) must hold.
 *
 * Gradle runs unit tests with the module directory (`app/`) as the working
 * directory; the repo-root-relative path is accepted as a fallback for other
 * runners.
 */
class ManifestPermissionTest {

    private fun manifestFile(): File {
        val candidates = listOf(
            File("src/main/AndroidManifest.xml"),
            File("app/src/main/AndroidManifest.xml"),
        )
        return candidates.first { it.isFile }
    }

    @Test
    fun manifestDeclaresVibratePermissionForHostHaptics() {
        val manifest = manifestFile().readText(Charsets.UTF_8)
        assertTrue(
            "AndroidManifest.xml must declare android.permission.VIBRATE",
            manifest.contains("android.permission.VIBRATE"),
        )
    }

    @Test
    fun manifestDoesNotRequestInternetKeepingTheAppFullyOffline() {
        val manifest = manifestFile().readText(Charsets.UTF_8)
        val internetPermission = Regex(
            "<uses-permission[^>]*android:name=\"android\\.permission\\.INTERNET\"[^>]*/>",
        )
        assertFalse(
            "the app must not declare android.permission.INTERNET",
            internetPermission.containsMatchIn(manifest),
        )
    }
}
