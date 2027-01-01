package io.github.mobilesignalmap

import android.content.Context
import android.database.sqlite.SQLiteFullException
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** The database needs Android, so these tests run on a phone or an emulator: ./gradlew connectedDebugAndroidTest */
class StoreTest {
    private val context: Context = InstrumentationRegistry.getInstrumentation().targetContext
    private lateinit var store: Store

    // 2026-12-29 04:00 UTC, noon in Manila
    private val noon = 1_798_516_800_000L
    private val day = 20816L
    private val legazpi = Fix(13.1391, 123.7438, 12f, 0, false, 0)
    private val elsewhere = Fix(13.2000, 123.7438, 12f, 0, false, 0)
    private val good = Verdict(Kind.SERVICE, code = "515-02", tech = "4g", dbm = -95)
    private val networks = Networks(listOf(org.json.JSONObject("""{"networks": [{"id": "globe", "name": "Globe", "codes": ["515-02"]}]}""")))

    @Before
    fun open() {
        context.deleteDatabase("mobile-signal-map.db")
        store = Store(context)
    }

    @After
    fun close() {
        store.close()
        context.deleteDatabase("mobile-signal-map.db")
    }

    private fun add(verdict: Verdict, fix: Fix = legazpi, minute: Int = 0, inside: Boolean? = null) =
        store.add(Measured(noon + minute * MINUTE_MS, day, fix, 1, "515-02", verdict, inside))

    @Test
    fun readingsThatCountComeBackWithTheirLevel() {
        add(good, inside = true)
        add(Verdict(Kind.NONE), minute = 1, inside = false)
        add(Verdict(Kind.EMERGENCY), minute = 2)
        add(Verdict(Kind.SERVICE, code = "515-02", tech = "2g"), minute = 3)
        add(good.copy(showed5g = true), minute = 6)
        add(Verdict(Kind.SATELLITE, code = "515-01"), minute = 4)
        add(Verdict(Kind.ROAMING, code = "515-03", tech = "4g", dbm = -80), minute = 5)
        val readings = store.readings(networks)
        assertEquals(listOf(3, 0, 0, 1, 3), readings.map { it.level })
        assertEquals(listOf(true, false, null, null, null), readings.map { it.inside })
        assertEquals(listOf(false, false, false, false, true), readings.map { it.showed5g })
        assertEquals(setOf("globe"), readings.map { it.network }.toSet())
        assertEquals(mapOf(cellAt(legazpi.lat, legazpi.lon) to 2), store.uncounted())
    }

    @Test
    fun aPlaceNeverToMeasureLosesItsReadings() {
        add(good)
        add(good, elsewhere)
        val cell = cellAt(legazpi.lat, legazpi.lon)
        store.addNever(cell)
        assertEquals(setOf(cell), store.never())
        assertEquals(listOf(cellAt(elsewhere.lat, elsewhere.lon)), store.readings(networks).map { it.place.cell })
        store.removeNever(cell)
        assertTrue(store.never().isEmpty())
    }

    @Test
    fun theServerKnowsOnlyWhatWasSent() {
        val ballot = Ballot(Key("ph:0500506012", "globe"), 2974, 3, null, 2)
        assertTrue(store.sending(listOf(ballot)))
        assertEquals("sent, but nobody said it arrived", emptySet<Ballot>(), store.answered("saved"))
        assertEquals(setOf(ballot.key), store.sent())
        store.answered(listOf(ballot), saved = true)
        assertEquals(setOf(ballot), store.answered("saved"))

        val usual = ballot.copy(level = 0, usual = true)
        store.sending(listOf(usual))
        store.answered(listOf(usual), saved = true)
        assertEquals("the new vote takes the place of the old one", setOf(usual), store.answered("saved"))

        val showed5g = ballot.copy(showed5g = true)
        store.sending(listOf(showed5g))
        store.answered(listOf(showed5g), saved = true)
        assertEquals(setOf(showed5g), store.answered("saved"))
    }

    @Test
    fun afterDeletingOnlyTheTokenIsLeftUntilTheServerKnows() {
        val ballot = Ballot(Key("ph:0500506012", "globe"), 2974, 3, null, null)
        val secret = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"
        store.sending(listOf(ballot))
        store.forgetLater(store.sent(), secret)
        store.answered(listOf(ballot), saved = true) // the answer comes after the owner has deleted it
        assertTrue(store.sent().isEmpty())
        assertEquals(listOf("374f1d2aa17a38790e88c7f83c7b0ee1"), store.toForget())
        store.deleteMeasured()
        assertEquals("deleting here does not cancel deleting there", 1, store.toForget().size)
        store.forgotten(store.toForget())
        assertTrue(store.toForget().isEmpty())
    }

    @Test
    fun deletedPositionsAreGoneFromTheFile() {
        repeat(500) { add(good, minute = it) }
        store.worked(1, noon / HOUR_MS)
        val file = context.getDatabasePath("mobile-signal-map.db")
        val cell = cellAt(legazpi.lat, legazpi.lon)
        assertTrue(cell in file.readBytes().toString(Charsets.ISO_8859_1))
        store.deleteMeasured()
        assertTrue(store.readings(networks).isEmpty() && store.workedHours().isEmpty() && store.placesOfCells().isEmpty())
        for (left in file.parentFile!!.listFiles { it: File -> it.name.startsWith("mobile-signal-map.db") }!!) {
            assertFalse(left.name, cell in left.readBytes().toString(Charsets.ISO_8859_1))
        }
    }

    @Test
    fun theExportHasOneLineForEachReading() {
        add(good, inside = true)
        add(Verdict(Kind.NONE), minute = 1)
        add(good.copy(showed5g = true), minute = 2)
        val text = StringBuilder().also { out -> store.export { out.append(it) } }.toString().trimEnd().split("\r\n")
        val cell = cellAt(legazpi.lat, legazpi.lon)
        assertEquals("time_utc,latitude,longitude,error_m,sim,sim_network,registered_network,result,technology,dbm,inside,hexagon,barangay,town,showed_5g", text[0])
        assertEquals("2026-12-29T04:00:00Z,13.139100,123.743800,12.0,1,515-02,515-02,service,4g,-95,yes,$cell,,,", text[1])
        assertEquals("2026-12-29T04:01:00Z,13.139100,123.743800,12.0,1,515-02,,none,,,,$cell,,,", text[2])
        assertEquals("2026-12-29T04:02:00Z,13.139100,123.743800,12.0,1,515-02,515-02,service,4g,-95,,$cell,,,yes", text[3])
        assertEquals(4, text.size)
    }

    @Test
    fun aFullPhoneIsNoticedAndKeepsWhatItHas() {
        add(good)
        store.writableDatabase.run { maximumSize = pageSize * 20 }
        assertThrows(SQLiteFullException::class.java) { repeat(5000) { add(good, minute = it) } }
        assertTrue(store.readings(networks).isNotEmpty())
    }
}
