package io.github.mobilesignalmap

import com.uber.h3core.LengthUnit
import com.uber.h3core.util.LatLng
import kotlin.math.abs

// Decides what a SIM's signal was at one moment. decide() only uses plain values, which makes every case testable.
// Unclear cases return SKIP with a reason and aren't stored as readings.

enum class Kind { SERVICE, NONE, EMERGENCY, ROAMING, SATELLITE, SKIP }

enum class Why {
    AIRPLANE, NO_PERMISSION, ROUGH_ONLY, LOCATION_OFF, SIM_NOT_READY, RADIO_OFF, BY_HAND, UNKNOWN, REFUSED, OTHER_CALL,
    WAIT, NO_POSITION, FAKE_POSITION, BAD_POSITION, WRONG_CLOCK, OLD_READING,
}

/**
 * One entry of ServiceState.getNetworkRegistrationInfoList(). `cellular` is false for Wi-Fi entries, because with Wi-Fi calling a
 * phone can be "in service" without any signal.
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

/** Signal strength of a cell. `dbm` is RSRP for 4G and SS-RSRP for 5G, or null if the phone doesn't report it. */
data class Cell(val tech: String, val dbm: Int?, val ageMs: Long, val code: String?)

/**
 * `cells` are the ones the SIM is connected to, and `heard` all that its radio detected, including other networks. `shows5g` is
 * true if Android displays 5G for this SIM. On 4G, that can also mean that 5G is only available.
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

/** `clockOffMs` is the difference between the phone's clock and the time of the position. */
data class Fix(val lat: Double, val lon: Double, val errorM: Float, val ageMs: Long, val fake: Boolean, val clockOffMs: Long)

/** `tech` and `dbm` belong to the network the SIM is registered on. `showed5g` is also true for 5G on top of 4G. */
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
 * `steadyMs` is how long sameState() has been true for this SIM. A lost network often returns within seconds, so every other state
 * has to last a minute. A SIM on its own network with a fresh signal strength counts immediately.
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

/** The result based on the radio alone, without position and waiting time. */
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
    if (rows.isEmpty()) return skip(Why.UNKNOWN) // a new ServiceState is "out of service" before the phone has searched

    val on = rows.filter { it.registered }
    if (on.isEmpty()) {
        return when {
            // The SIM's own network refused the connection, so there is a signal. A refusal by another network proves nothing.
            rows.any { it.refused && (it.code == null || networks.same(it.code, home)) } -> skip(Why.REFUSED)
            // Two SIMs often share one radio, and a call on one can disconnect the other.
            phone.callOnOtherSim -> skip(Why.OTHER_CALL)
            // Many phones don't report refusals. But a good cell of the SIM's own network means there is a signal.
            phone.heard.any {
                it.ageMs in 0..FRESH_MS && levelOf(it.tech, it.dbm) == 3 && it.code != null && networks.same(it.code, home)
            } -> skip(Why.REFUSED)
            rows.any { it.emergency } -> Verdict(Kind.EMERGENCY)
            else -> Verdict(Kind.NONE)
        }
    }

    val row = on.find { it.data } ?: on.first() // calls can use 2G while data uses 4G
    if (on.any { it.satellite || networks.isSatellite(it.code) }) return Verdict(Kind.SATELLITE, code = row.code)
    if (row.code == null || row.tech == null) return skip(Why.UNKNOWN)
    fun strengthOf(tech: String) = phone.cells.find { cell ->
        cell.tech == tech && cell.ageMs in 0..FRESH_MS && levelOf(cell.tech, cell.dbm) != null &&
            (cell.code == null || networks.same(cell.code, row.code)) // some phones include cells of the other SIM
    }?.dbm
    // On non-standalone 5G, the entry says 4G. Android's 5G display isn't enough, so a 5G signal strength is required too.
    // Even both together don't prove a connection, so no text may claim one.
    val showed5g = row.tech == "5g" || row.tech == "4g" && phone.shows5g && strengthOf("5g") != null
    val kind = if (networks.same(row.code, home)) Kind.SERVICE else Kind.ROAMING
    return Verdict(kind, code = row.code, tech = row.tech, dbm = strengthOf(row.tech), showed5g = showed5g)
}

/** "Emergency calls only" and "no service" count as the same state, because phones switch back and forth between them. */
fun sameState(a: Verdict, b: Verdict): Boolean = a.why == b.why && (a.kind == b.kind || lost(a) && lost(b))

fun lost(verdict: Verdict): Boolean = verdict.kind == Kind.NONE || verdict.kind == Kind.EMERGENCY

/** How long a SIM has been in the same state. `now` is the time since boot, which users can't change. */
class Steady {
    private var last: Verdict? = null
    private var since = 0L
    private var seen = 0L

    fun update(radio: Verdict, now: Long): Long {
        // After a gap, the state in between is unknown, so the time starts again.
        if (last?.let { sameState(it, radio) } != true || now - seen > GAP_MS) since = now
        last = radio
        seen = now
        return now - since
    }
}

/**
 * Keeps the user's indoor or outdoor answer until the phone has moved away. If there's no accurate position within the first
 * minute, the phone may already have moved, so the answer is dropped too.
 */
class Stay {
    private var said: Boolean? = null
    private var since = 0L
    private var place: Fix? = null

    /** Returns the answer if it's still valid, or null. */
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
