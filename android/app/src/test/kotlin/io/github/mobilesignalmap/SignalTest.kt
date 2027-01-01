package io.github.mobilesignalmap

import java.io.File
import io.github.mobilesignalmap.Kind.EMERGENCY
import io.github.mobilesignalmap.Kind.NONE
import io.github.mobilesignalmap.Kind.ROAMING
import io.github.mobilesignalmap.Kind.SATELLITE
import io.github.mobilesignalmap.Kind.SERVICE
import io.github.mobilesignalmap.Kind.SKIP
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

val philippines = Networks(listOf(JSONObject(File("../../networks/ph.json").readText())))

class SignalTest {
    private val voice = Row(cellular = true, data = false, registered = true, code = "515-02", tech = "4g")
    private val data = voice.copy(data = true)
    private val lostVoice = Row(cellular = true, data = false, registered = false, code = null, tech = null)
    private val lostData = lostVoice.copy(data = true)
    private val wifi = Row(cellular = false, data = true, registered = true, code = null, tech = null)

    private val phone = Phone(
        airplane = false, mayReadPhone = true, mayLocate = true, locationOn = true, simReady = true, home = "515-02",
        radioOn = true, byHand = false, callOnOtherSim = false,
        rows = listOf(voice, data), cells = listOf(Cell("4g", -95, ageMs = 2_000, code = "515-02")), heard = emptyList(), shows5g = false,
    )
    private val gone = phone.copy(rows = listOf(lostVoice, lostData), cells = emptyList())
    private val fix = Fix(13.1391, 123.7438, errorM = 12f, ageMs = 3_000, fake = false, clockOffMs = 400)

    private fun ask(phone: Phone, fix: Fix? = this.fix, steadyMs: Long = STEADY_MS) = decide(phone, fix, steadyMs, philippines)

    private fun skips(why: Why, phone: Phone, fix: Fix? = this.fix, steadyMs: Long = STEADY_MS) =
        assertEquals(Verdict(SKIP, why), ask(phone, fix, steadyMs))

    // The six results

    @Test
    fun `on its own network`() = assertEquals(Verdict(SERVICE, code = "515-02", tech = "4g", dbm = -95), ask(phone))

    @Test
    fun `no signal`() = assertEquals(Verdict(NONE), ask(gone))

    @Test
    fun `emergency calls only`() =
        assertEquals(Verdict(EMERGENCY), ask(gone.copy(rows = listOf(lostVoice.copy(emergency = true), lostData))))

    @Test
    fun `on another network`() {
        val rows = listOf(voice.copy(code = "515-03"), data.copy(code = "515-03"))
        val got = ask(phone.copy(rows = rows, cells = listOf(Cell("4g", -88, 0, "515-03"))))
        assertEquals(Verdict(ROAMING, code = "515-03", tech = "4g", dbm = -88), got)
    }

    @Test
    fun `satellite, told by the phone or by the network code`() {
        assertEquals(SATELLITE, ask(phone.copy(rows = listOf(data.copy(satellite = true)))).kind)
        assertEquals(SATELLITE, ask(phone.copy(rows = listOf(data.copy(code = "515-01")))).kind)
    }

    @Test
    fun `a phone that lost its satellite has no signal, also when the satellite mark stays`() =
        assertEquals(NONE, ask(gone.copy(rows = listOf(lostData.copy(satellite = true)))).kind)

    @Test
    fun `moments that do not count`() {
        // The phone reports "no signal" in all of these, but that isn't reliable.
        skips(Why.AIRPLANE, gone.copy(airplane = true))
        skips(Why.NO_PERMISSION, gone.copy(mayReadPhone = false))
        skips(Why.ROUGH_ONLY, gone.copy(mayLocate = false))
        skips(Why.LOCATION_OFF, gone.copy(locationOn = false))
        skips(Why.SIM_NOT_READY, gone.copy(simReady = false))
        skips(Why.SIM_NOT_READY, gone.copy(home = null))
        skips(Why.RADIO_OFF, gone.copy(radioOn = false))
        skips(Why.BY_HAND, gone.copy(byHand = true))
        skips(Why.OTHER_CALL, gone.copy(callOnOtherSim = true))
        skips(Why.WAIT, gone, steadyMs = STEADY_MS - 1)
        skips(Why.NO_POSITION, gone, fix = null)
        skips(Why.NO_POSITION, gone, fix.copy(ageMs = FRESH_MS + 1))
        skips(Why.NO_POSITION, gone, fix.copy(ageMs = -1))
        skips(Why.FAKE_POSITION, gone, fix.copy(fake = true))
        skips(Why.BAD_POSITION, gone, fix.copy(errorM = MAX_FIX_ERROR_M + 0.1f))
        skips(Why.WRONG_CLOCK, gone, fix.copy(clockOffMs = -CLOCK_MS - 1))
    }

    @Test
    fun `a phone on its own network does not wait, but needs a position too`() {
        assertEquals(SERVICE, ask(phone, steadyMs = 0).kind)
        skips(Why.OLD_READING, phone.copy(cells = emptyList()), steadyMs = 0)
        skips(Why.NO_POSITION, phone, fix = null)
        assertEquals(SERVICE, ask(phone, fix.copy(errorM = MAX_FIX_ERROR_M.toFloat(), ageMs = FRESH_MS)).kind)
    }

    // Special cases

    @Test
    fun `wifi calling is not signal`() = assertEquals(NONE, ask(gone.copy(rows = listOf(wifi, lostVoice, lostData))).kind)

    @Test
    fun `a state without cellular rows is not known yet`() {
        skips(Why.UNKNOWN, gone.copy(rows = emptyList()))
        skips(Why.UNKNOWN, gone.copy(rows = listOf(wifi)))
    }

    @Test
    fun `an empty cell list does not mean no signal`() {
        skips(Why.OLD_READING, phone.copy(cells = emptyList()))
        assertEquals(Verdict(SERVICE, code = "515-02", tech = "2g"), ask(phone.copy(rows = listOf(voice.copy(tech = "2g")), cells = emptyList())))
    }

    @Test
    fun `an old strength, a missing one or an impossible one is not used`() {
        for (cell in listOf(Cell("4g", -95, FRESH_MS + 1, null), Cell("4g", -95, -1, null), Cell("4g", null, 0, null), Cell("4g", Int.MAX_VALUE, 0, null), Cell("4g", 0, 0, null))) {
            skips(Why.OLD_READING, phone.copy(cells = listOf(cell)))
        }
    }

    @Test
    fun `a cell of the other SIM is not used`() {
        val other = Cell("4g", -70, 0, "515-66")
        skips(Why.OLD_READING, phone.copy(cells = listOf(other)))
        assertEquals(-95, ask(phone.copy(cells = listOf(other) + phone.cells)).dbm)
    }

    @Test
    fun `5G beside 4G does not replace the number of the 4G that carries the phone`() {
        val cells = listOf(Cell("5g", -80, 0, null), Cell("4g", -112, 0, null))
        assertEquals(Verdict(SERVICE, code = "515-02", tech = "4g", dbm = -112), ask(phone.copy(cells = cells)))
    }

    @Test
    fun `5G on its own`() {
        val rows = listOf(lostVoice, data.copy(tech = "5g"))
        assertEquals(
            Verdict(SERVICE, code = "515-02", tech = "5g", dbm = -101, showed5g = true),
            ask(phone.copy(rows = rows, cells = listOf(Cell("5g", -101, 0, null)))),
        )
    }

    @Test
    fun `5G on top of 4G counts when Android shows it and there is a 5G strength, and the strength stays that of the 4G`() {
        val both = phone.copy(shows5g = true, cells = phone.cells + Cell("5g", -101, FRESH_MS, null))
        assertEquals(Verdict(SERVICE, code = "515-02", tech = "4g", dbm = -95, showed5g = true), ask(both))
    }

    @Test
    fun `the 5G sign alone does not count, and neither does a 5G cell alone`() {
        val near = Cell("5g", -101, 0, "515-02")
        fun showed5g(shows5g: Boolean, vararg cells: Cell) = ask(phone.copy(shows5g = shows5g, cells = phone.cells + cells)).showed5g
        assertEquals(true, showed5g(shows5g = true, near))
        assertEquals("many phones show 5G wherever the 4G could add it", false, showed5g(shows5g = true))
        assertEquals("a 5G cell in the air, but Android does not show 5G", false, showed5g(shows5g = false, near))
        for (cell in listOf(near.copy(ageMs = FRESH_MS + 1), near.copy(dbm = null), near.copy(dbm = Int.MAX_VALUE), near.copy(code = "515-03"))) {
            assertEquals("$cell", false, showed5g(shows5g = true, cell))
        }
        val slow = phone.copy(shows5g = true, rows = listOf(data.copy(tech = "3g")), cells = listOf(near))
        assertEquals("5G comes on top of 4G, never of 3G", false, ask(slow).showed5g)
    }

    @Test
    fun `data without calls is service, and calls without data too`() {
        assertEquals("4g", ask(phone.copy(rows = listOf(lostVoice, data))).tech)
        assertEquals("2g", ask(phone.copy(rows = listOf(voice.copy(tech = "2g"), lostData))).tech)
        assertEquals("data decides when both are there", "4g", ask(phone.copy(rows = listOf(voice.copy(tech = "2g"), data))).tech)
    }

    @Test
    fun `an unknown network or technology is not guessed`() {
        skips(Why.UNKNOWN, phone.copy(rows = listOf(data.copy(code = null))))
        skips(Why.UNKNOWN, phone.copy(rows = listOf(data.copy(tech = null))))
    }

    @Test
    fun `a no from its own network is not no signal, a no from another network is`() {
        skips(Why.REFUSED, gone.copy(rows = listOf(lostData.copy(refused = true))))
        skips(Why.REFUSED, gone.copy(rows = listOf(lostData.copy(refused = true, code = "515-02"))))
        assertEquals(NONE, ask(gone.copy(rows = listOf(lostData.copy(refused = true, code = "515-03")))).kind)
    }

    @Test
    fun `a good cell of its own network that it is not on is not no signal`() {
        val own = Cell("4g", GOOD_DBM, FRESH_MS, "515-02")
        skips(Why.REFUSED, gone.copy(heard = listOf(own)))
        skips(Why.REFUSED, gone.copy(rows = listOf(lostVoice.copy(emergency = true), lostData), heard = listOf(own)))
        skips(Why.REFUSED, gone.copy(home = "515-03", heard = listOf(own.copy(code = "515-05"))))
        skips(Why.OTHER_CALL, gone.copy(callOnOtherSim = true, heard = listOf(own)))
        // A weak cell may be too weak to connect to, an old one may be gone, and another network's cell proves nothing.
        for (cell in listOf(own.copy(dbm = GOOD_DBM - 1), own.copy(dbm = null), own.copy(ageMs = FRESH_MS + 1), own.copy(code = "515-03"), own.copy(code = null))) {
            assertEquals("$cell", NONE, ask(gone.copy(heard = listOf(cell))).kind)
        }
    }

    @Test
    fun `two codes of one network are not roaming`() {
        val rows = listOf(data.copy(code = "515-05"))
        assertEquals(SERVICE, ask(phone.copy(home = "515-03", rows = rows, cells = listOf(Cell("4g", -99, 0, "515-03")))).kind)
        assertEquals(SERVICE, ask(phone.copy(home = "310-260", rows = listOf(data.copy(code = "310-260")), cells = listOf(Cell("4g", -99, 0, null)))).kind)
    }

    // The one-minute wait

    @Test
    fun `the minute starts again after a change or a gap, but not between emergency only and no signal`() {
        val steady = Steady()
        assertEquals(0, steady.update(Verdict(NONE), 5_000))
        assertEquals(10_000, steady.update(Verdict(EMERGENCY), 15_000))
        assertEquals(20_000, steady.update(Verdict(NONE), 25_000))
        assertEquals(0, steady.update(Verdict(SERVICE, tech = "4g"), 35_000))
        assertEquals(10_000, steady.update(Verdict(SERVICE, tech = "2g"), 45_000))
        assertEquals(0, steady.update(Verdict(SERVICE, tech = "2g"), 45_000 + GAP_MS + 1))
        assertEquals(0, steady.update(Verdict(SKIP, Why.AIRPLANE), 80_000))
        assertEquals(0, steady.update(Verdict(SKIP, Why.LOCATION_OFF), 90_000))
    }

    // Inside or outside

    private fun north(metres: Int) = fix.copy(lat = fix.lat + metres / 111_195.0)

    @Test
    fun `the answer stays until the phone has left the place`() {
        val stay = Stay()
        assertEquals(null, stay.update(null, fix, 0))
        assertEquals(true, stay.update(true, null, 10_000))
        assertEquals("the place is where it is first found", true, stay.update(true, fix, 10_000 + MINUTE_MS))
        assertEquals("no position does not mean it has left", true, stay.update(true, null, HOUR_MS))
        assertEquals("a rough one does not either", true, stay.update(true, north(900).copy(errorM = MAX_FIX_ERROR_M + 1f), HOUR_MS))
        assertEquals(true, stay.update(true, north(99), HOUR_MS))
        assertEquals(null, stay.update(true, north(101), HOUR_MS))
        assertEquals("and it does not come back", null, stay.update(null, fix, HOUR_MS))
        assertEquals("a new answer belongs to the new place", false, stay.update(false, north(900), HOUR_MS))
        assertEquals(false, stay.update(false, north(950), 2 * HOUR_MS))
    }

    @Test
    fun `an answer without a position for a minute is not carried to the next place`() {
        val stay = Stay()
        assertEquals(true, stay.update(true, null, 0))
        assertEquals(true, stay.update(true, null, MINUTE_MS + 1))
        assertEquals(null, stay.update(true, north(6_000), MINUTE_MS + 2))
    }

    @Test
    fun `an answer is tied to its place at once, not when the first reading is stored`() {
        val stay = Stay()
        assertEquals(true, stay.update(true, fix, 0))
        assertEquals(null, stay.update(true, north(1_000), 20_000))
    }

    @Test
    fun `network codes`() {
        assertEquals("515-02", plmn("51502"))
        assertEquals("310-260", plmn("310260"))
        assertNull(plmn(""))
        assertNull(plmn(null))
        assertEquals("smart", philippines.ofCode("51505")?.id)
        assertNull(philippines.ofCode("515-01"))
    }
}
