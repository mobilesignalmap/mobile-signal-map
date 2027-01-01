package io.github.mobilesignalmap

import java.util.TreeSet
import org.junit.Assert.assertEquals
import org.junit.Test

class HexagonsTest {
    private val cell = cellAt(13.1391, 123.7438)
    private val hour = 20816 * 24L

    private fun reading(level: Int, network: String = "globe", sim: Int = 1, barangay: String? = null, day: Long = 20816) =
        Reading(hour * HOUR_MS + (day - 20816) * 24 * HOUR_MS, day, sim, network, Place(cell, barangay), level, null)

    @Test
    fun `no signal waits until the SIM has shown that it works`() {
        val readings = listOf(reading(0))
        assertEquals(listOf(Finding("globe", 0, 1, 20816, unproven = true)), findingsOf(readings, emptyMap())[cell])
        assertEquals(listOf(Finding("globe", 0, 1, 20816, unproven = false)), findingsOf(readings, mapOf(1 to TreeSet(listOf(hour))))[cell])
    }

    @Test
    fun `the last day is the last one measured, whatever it had`() {
        val readings = listOf(reading(0), reading(3, day = 20820))
        assertEquals(listOf(Finding("globe", 0, 2, 20820, unproven = false)), findingsOf(readings, mapOf(1 to TreeSet(listOf(hour))))[cell])
    }

    @Test
    fun `an unproven no signal does not change what is proven`() {
        val findings = findingsOf(listOf(reading(3), reading(0, sim = 2, day = 20817)), emptyMap())
        assertEquals(listOf(Finding("globe", 3, 1, 20816, unproven = false)), findings[cell])
    }

    @Test
    fun `one line for each network, by alphabet, over all barangays in the hexagon`() {
        val readings = listOf(reading(2, "smart", sim = 2), reading(3, barangay = "0500506012"), reading(1, barangay = "0500506013", day = 20817))
        assertEquals(listOf("globe" to 1, "smart" to 2), findingsOf(readings, emptyMap()).getValue(cell).map { it.network to it.level })
        assertEquals(2, findingsOf(readings, emptyMap()).getValue(cell).first().days)
    }
}
