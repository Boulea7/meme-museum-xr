package io.github.boulea7.mememuseum.bridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Boundary tests for the duration -> PICO controller LRA cue mapping. The
 * bridge clamps to 0..100 ms first; the Spatial custom pulse API accepts
 * duration 5..200 ms and level/frequency ranges that the policy fixes.
 */
class HapticCuePolicyTest {

    @Test
    fun mapsTypicalGameCuesToTheVerifiedTemplateProfile() {
        val cue = HapticCuePolicy.toCue(15)
        assertEquals(42, cue.level)
        assertEquals(180, cue.frequencyHz)
        assertEquals(15, cue.durationMs)
    }

    @Test
    fun clampsShortAndLongDurationsIntoTheSdkRange() {
        assertEquals(5, HapticCuePolicy.toCue(1).durationMs)
        assertEquals(5, HapticCuePolicy.toCue(4).durationMs)
        assertEquals(100, HapticCuePolicy.toCue(100).durationMs)
        // Defensive upper clamp even though BridgePolicy already caps at 100.
        assertEquals(200, HapticCuePolicy.toCue(500).durationMs)
    }

    @Test
    fun zeroAndNegativeDurationsAreNoOps() {
        assertFalse(HapticCuePolicy.shouldPulse(0L))
        assertFalse(HapticCuePolicy.shouldPulse(-12L))
        assertTrue(HapticCuePolicy.shouldPulse(1L))
        assertTrue(HapticCuePolicy.shouldPulse(40L))
    }
}
