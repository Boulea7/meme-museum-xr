package io.github.boulea7.mememuseum.bridge

import com.pico.spatial.ui.platform.HandController
import com.pico.spatial.ui.platform.HandControllerHapticType
import com.pico.spatial.ui.platform.SpatialHandControllerHaptic

/**
 * [HapticDriver] over the PICO Spatial SDK controller LRA
 * (`LocalHandControllerHaptic.current`), which drives the 6DoF controller
 * motors on PICO OS 6. The system [SystemVibratorHapticDriver] is kept as a
 * fallback for preview/non-headset environments or when the Spatial call
 * fails; the AndroidManifest declares `VIBRATE` for that path.
 *
 * Every call is wrapped: haptics must never break the JS bridge thread or the
 * game loop. Duration is already clamped to 0..100 ms by [BridgePolicy];
 * [HapticCuePolicy] maps it into the SDK's 5..200 ms custom range.
 */
class SpatialControllerHapticDriver(
    private val platformHaptic: SpatialHandControllerHaptic?,
    private val fallback: HapticDriver? = null,
) : HapticDriver {

    override fun vibrate(durationMs: Long) {
        if (!HapticCuePolicy.shouldPulse(durationMs)) return
        val cue = HapticCuePolicy.toCue(durationMs)
        val spatialDelivered = runCatching {
            val customType = HandControllerHapticType.custom(
                level = cue.level,
                frequency = cue.frequencyHz,
                duration = cue.durationMs,
            ).coerceToValidRange()
            // The primary ray controller is the deliberate-commit hand.
            platformHaptic?.feedback(customType, HandController.Right)
            platformHaptic != null
        }.getOrDefault(false)

        if (!spatialDelivered) {
            runCatching { fallback?.vibrate(durationMs) }
        }
    }
}
