package io.github.mobilesignalmap

import com.uber.h3core.LengthUnit
import com.uber.h3core.util.LatLng
import kotlin.math.abs

// What did one SIM have at one moment? decide() answers it from plain values, so that every case has a test.
// When we cannot be sure, the answer is SKIP and the reason why. A skipped moment gives no reading.

enum class Kind { SERVICE, NONE, EMERGENCY, ROAMING, SATELLITE, SKIP }

enum class Why {
    AIRPLANE, NO_PERMISSION, ROUGH_ONLY, LOCATION_OFF, SIM_NOT_READY, RADIO_OFF, BY_HAND, UNKNOWN, REFUSED, OTHER_CALL,
    WAIT, NO_POSITION, FAKE_POSITION, BAD_POSITION, WRONG_CLOCK, OLD_READING,
}

/**
 * One row of ServiceState.getNetworkRegistrationInfoList(). cellular is false for a row about Wi-Fi: Wi-Fi calling can
 * make a phone say "in service" where there is no signal at all.
 */
data class Row(
    val cellular: Boolean,
    val data: Boolean,
    val registered: Boolean,
    val code: String?,
    val tech: String?,
    val emergency: Boolean = false,
    val satellite: Boolean = false,
    val refused: Boolean = false,
)

/** The strength of one cell. dbm is RSRP for 4G and SS-RSRP for 5G, or null when the phone gives none. */
data class Cell(val tech: String, val dbm: Int?, val ageMs: Long, val code: String?)

/**
 * cells are those the SIM is connected to. heard has every cell its radio picked up, also of networks it may not use.
 * shows5g: Android shows 5G for this SIM. With 4G it does that also where 5G is only possible.
 */
data class Phone(
    val airplane: Boolean,
    val mayReadPhone: Boolean,
    val mayLocate: Boolean,
    val locationOn: Boolean,
    val simReady: Boolean,
    val home: String?,
    val radioOn: Boolean,
    val byHand: Boolean,
    val callOnOtherSim: Boolean,
    val rows: List<Row>,
    val cells: List<Cell>,
    val heard: List<Cell>,
    val shows5g: Boolean,
)

/** clockOffMs is how far the phone's clock is from the time that came with the position. */
data class Fix(val lat: Double, val lon: Double, val errorM: Float, val ageMs: Long, val fake: Boolean, val clockOffMs: Long)

/** tech and dbm are of the network that carries the SIM. showed5g is also true when the phone showed 5G on top of 4G. */
data class Verdict(
    val kind: Kind,
    val why: Why? = null,
    val code: String? = null,
    val tech: String? = null,
    val dbm: Int? = null,
    val showed5g: Boolean = false,
)

const val STEADY_MS = 60_000L
const val FRESH_MS = 15_000L
const val CLOCK_MS = 10 * 60_000L
const val GAP_MS = 30_000L

/**
 * steadyMs is how long sameState() has been true for this SIM. A phone that has lost its network may find it again in a few
 * seconds, so that has to last. A phone that is on its network, with a fresh strength, is sure at once.
 */
fun decide(phone: Phone, fix: Fix?, steadyMs: Long, networks: Networks): Verdict {
    val radio = radioOf(phone, networks)
    return when {
        radio.kind == Kind.SKIP -> radio
        radio.kind != Kind.SERVICE && steadyMs < STEADY_MS -> skip(Why.WAIT)
        fix == null || fix.ageMs !in 0..FRESH_MS -> skip(Why.NO_POSITION)
        fix.fake -> skip(Why.FAKE_POSITION)
        fix.errorM > MAX_FIX_ERROR_M -> skip(Why.BAD_POSITION)
        abs(fix.clockOffMs) > CLOCK_MS -> skip(Why.WRONG_CLOCK)
        radio.kind == Kind.SERVICE && levelOf(radio.tech, radio.dbm) == null -> skip(Why.OLD_READING)
        else -> radio
    }
}

/** The part of the answer that comes from the radio alone, without the position and the waiting time. */
fun radioOf(phone: Phone, networks: Networks): Verdict {
    when {
        phone.airplane -> return skip(Why.AIRPLANE)
        !phone.mayReadPhone -> return skip(Why.NO_PERMISSION)
        !phone.mayLocate -> return skip(Why.ROUGH_ONLY)
        !phone.locationOn -> return skip(Why.LOCATION_OFF) // Android then hides cells and network codes without an error
        !phone.simReady -> return skip(Why.SIM_NOT_READY)
        !phone.radioOn -> return skip(Why.RADIO_OFF)
        phone.byHand -> return skip(Why.BY_HAND)
    }
    val home = phone.home ?: return skip(Why.SIM_NOT_READY)
    val rows = phone.rows.filter { it.cellular }
    if (rows.isEmpty()) return skip(Why.UNKNOWN) // a new state says "out of service" before the phone has looked

    val on = rows.filter { it.registered }
    if (on.isEmpty()) {
        return when {
            // The SIM's own network answered and said no, so there is signal. Another network's no proves nothing.
            rows.any { it.refused && (it.code == null || networks.same(it.code, home)) } -> skip(Why.REFUSED)
            // Two SIMs often share one radio. A call on one can take the other off its network.
            phone.callOnOtherSim -> skip(Why.OTHER_CALL)
            // Many phones do not tell of a no. But one that hears a good cell of the SIM's own network has signal.
            phone.heard.any {
                it.ageMs in 0..FRESH_MS && levelOf(it.tech, it.dbm) == 3 && it.code != null && networks.same(it.code, home)
            } -> skip(Why.REFUSED)
            rows.any { it.emergency } -> Verdict(Kind.EMERGENCY)
            else -> Verdict(Kind.NONE)
        }
    }

    val row = on.find { it.data } ?: on.first() // calls may go over 2G while the internet comes over 4G
    if (on.any { it.satellite || networks.isSatellite(it.code) }) return Verdict(Kind.SATELLITE, code = row.code)
    if (row.code == null || row.tech == null) return skip(Why.UNKNOWN)
    fun strengthOf(tech: String) = phone.cells.find { cell ->
        cell.tech == tech && cell.ageMs in 0..FRESH_MS && levelOf(cell.tech, cell.dbm) != null &&
            (cell.code == null || networks.same(cell.code, row.code)) // some phones mix in the other SIM's cells
    }?.dbm
    // With 5G on top of 4G the row says 4G. What Android shows is not enough: there must be a 5G strength too. Both together
    // are still no proof of a connection, so no text may say that there was one.
    val showed5g = row.tech == "5g" || row.tech == "4g" && phone.shows5g && strengthOf("5g") != null
    val kind = if (networks.same(row.code, home)) Kind.SERVICE else Kind.ROAMING
    return Verdict(kind, code = row.code, tech = row.tech, dbm = strengthOf(row.tech), showed5g = showed5g)
}

/** "Emergency calls only" and "no service" are both "not on its own network", and a phone goes back and forth between them. */
fun sameState(a: Verdict, b: Verdict): Boolean = a.why == b.why && (a.kind == b.kind || lost(a) && lost(b))

fun lost(verdict: Verdict): Boolean = verdict.kind == Kind.NONE || verdict.kind == Kind.EMERGENCY

/** How long one SIM has been in the same state. now is the time since the phone started, which nobody can set. */
class Steady {
    private var last: Verdict? = null
    private var since = 0L
    private var seen = 0L

    fun update(radio: Verdict, now: Long): Long {
        // After a gap we do not know what happened in between, so the minute starts again.
        if (last?.let { sameState(it, radio) } != true || now - seen > GAP_MS) since = now
        last = radio
        seen = now
        return now - since
    }
}

/**
 * What the owner said about inside or outside stays true until the phone has left that place. A phone that gives no exact
 * position in the first minute may have left before it does, so then the answer goes too.
 */
class Stay {
    private var said: Boolean? = null
    private var since = 0L
    private var place: Fix? = null

    /** What is still true of the owner's answer: the same, or null. */
    fun update(answer: Boolean?, fix: Fix?, now: Long): Boolean? {
        if (answer != said) {
            said = answer
            since = now
            place = null
        }
        if (said == null || fix == null || fix.errorM > MAX_FIX_ERROR_M) return said
        val there = place ?: fix.takeIf { now - since <= MINUTE_MS }
        place = there
        if (there == null || metres(there, fix) > 2 * MAX_FIX_ERROR_M) said = null
        return said
    }
}

fun metres(a: Fix, b: Fix): Double = h3.greatCircleDistance(LatLng(a.lat, a.lon), LatLng(b.lat, b.lon), LengthUnit.m)

private fun skip(why: Why) = Verdict(Kind.SKIP, why)
