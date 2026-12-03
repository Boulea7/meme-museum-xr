package io.github.boulea7.mememuseum.bridge

/**
 * Pure mapping from the bridge's clamped cue duration (BridgePolicy caps it at
 * 0..100 ms) to the PICO Spatial controller LRA custom-pulse parameters used
 * by `HandControllerHapticType.custom(level, frequency, duration)`:
 * level 0..100, frequency 50..500 Hz, duration 5..200 ms.
 *
 * The web game only requests 15-40 ms deliberate-commit cues; the fixed
 * 42 / 180 Hz profile matches the cloud-verified Vibe Lab template pulse
 * (SpatialHapticFeedback.commitPinch uses 45 / 180 / 18). Keeping the mapping
 * framework-free lets the JVM unit tests lock the boundary behavior.
 */
object HapticCuePolicy {
    const val DEFAULT_LEVEL: Int = 42
    const val DEFAULT_FREQUENCY_HZ: Int = 180
    const val MIN_DURATION_MS: Int = 5
    const val MAX_DURATION_MS: Int = 200

    data class Cue(val level: Int, val frequencyHz: Int, val durationMs: Int)

    /** A zero/negative requested duration is a deliberate no-op (the web may send 0). */
    fun shouldPulse(durationMs: Long): Boolean = durationMs > 0L

    fun toCue(durationMs: Long): Cue = Cue(
        level = DEFAULT_LEVEL,
        frequencyHz = DEFAULT_FREQUENCY_HZ,
        durationMs = durationMs.coerceIn(MIN_DURATION_MS.toLong(), MAX_DURATION_MS.toLong()).toInt(),
    )
}
