package io.github.mobilesignalmap

import java.util.TreeSet
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VoteTest {
    private val cell = cellAt(13.1391, 123.7438)
    private val home = Place(cell, "0500506012", "0500506000")
    private val noon = 20816 * 24 * HOUR_MS + 12 * HOUR_MS

    private fun reading(level: Int, minute: Int, second: Int = 0, day: Long = 20816, sim: Int = 1, place: Place = home, inside: Boolean? = null, showed5g: Boolean = false) =
        Reading(noon + (day - 20816) * 24 * HOUR_MS + minute * MINUTE_MS + second * 1000, day, sim, "globe", place, level, inside, showed5g)

    private fun vote(vararg readings: Reading) = voteOf(visitsOf(readings.toList()).values.single())

    @Test
    fun `the middle reading of a day decides, and then the middle day`() {
        assertEquals(Vote(20816, 3, null, null), vote(reading(3, 0), reading(0, 1), reading(3, 2)))
        val good = Array(50) { reading(3, it) }
        assertEquals(0, vote(*good, reading(0, 0, day = 20817), reading(0, 0, day = 20818))!!.level)
    }

    @Test
    fun `a minute counts once, however many readings it has`() {
        val fast = Array(6) { reading(0, 0, second = it * 9) }
        assertEquals(3, vote(*fast, reading(3, 1), reading(3, 2))!!.level)
    }

    @Test
    fun `with two SIMs of one network the better one counts`() {
        val both = Array(4) { reading(if (it % 2 == 0) 3 else 0, it / 2, sim = it % 2) }
        assertEquals(3, vote(*both)!!.level)
        assertEquals("one good moment does not make a minute good", 0, vote(*Array(3) { reading(if (it == 0) 3 else 0, 0, second = it * 10) })!!.level)
    }

    @Test
    fun `a strength that Android cannot mean is not used`() {
        assertEquals(listOf(null, 2, 3, null), listOf(-141, -140, -43, -42).map { levelOf("4g", it) })
        assertEquals(listOf(null, 2, 3, null), listOf(-157, -156, -31, -30).map { levelOf("5g", it) })
    }

    @Test
    fun `inside and outside are also counted apart`() {
        val got = vote(reading(0, 0, inside = true), reading(3, 1, inside = false), reading(3, 2, inside = false), reading(2, 3))
        assertEquals(Vote(20816, 2, inside = 0, outside = 3), got)
    }

    @Test
    fun `one moment on 5G is enough to say so, and without one the vote says nothing`() {
        val one = vote(reading(3, 0, second = 10), reading(3, 0, second = 20, showed5g = true), reading(2, 1), reading(2, 2))
        assertEquals(Vote(20816, 2, null, null, showed5g = true), one)
        assertEquals("also from the other SIM of the same network", true, vote(reading(3, 0), reading(2, 0, sim = 2, showed5g = true))!!.showed5g)
        assertNull(vote(reading(3, 0))!!.showed5g)
    }

    @Test
    fun `another place or network is another spot`() {
        val road = home.copy(barangay = "0500506013")
        assertEquals(3, visitsOf(listOf(reading(3, 0), reading(3, 1, place = road), reading(3, 2).copy(network = "smart"))).size)
    }

    @Test
    fun `no signal counts only if the SIM worked within 7 days, before or after`() {
        val lost = reading(0, 0)
        val hour = lost.time / HOUR_MS
        fun with(vararg hours: Long) = proven(lost, mapOf(1 to TreeSet(hours.toList())))
        assertFalse(proven(lost, emptyMap()))
        assertFalse(with(hour - 7 * 24 - 1, hour + 7 * 24 + 1))
        assertTrue(with(hour - 7 * 24))
        assertTrue(with(hour + 7 * 24))
        assertFalse("another SIM proves nothing", proven(lost, mapOf(2 to TreeSet(listOf(hour)))))
        assertTrue("signal needs no proof", proven(reading(1, 0), emptyMap()))
    }

    @Test
    fun `no visits, no vote`() = assertNull(voteOf(emptyList()))
}
