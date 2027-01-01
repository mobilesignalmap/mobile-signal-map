package io.github.mobilesignalmap

import java.util.NavigableSet

// Combines readings into one vote per area and network, with the rules of core/vote.js. Only usuallyNone() is missing there,
// because the website asks the user instead.

/** A measurement that counts. `level` is 0 (no signal) to 3 (good). */
data class Reading(
    val time: Long,
    val day: Long,
    val sim: Int,
    val network: String,
    val place: Place,
    val level: Int,
    val inside: Boolean?,
    val showed5g: Boolean = false,
)

/** One phone in one place for a minute. `inside` is null if the user didn't say. `showed5g` is true if any of its SIMs showed 5G. */
data class Visit(val day: Long, val level: Int, val inside: Boolean?, val showed5g: Boolean = false)

/** `showed5g` is true or null, never false, because a phone without 5G says nothing about 5G in that place. */
data class Vote(val day: Long, val level: Int, val inside: Int?, val outside: Int?, val showed5g: Boolean? = null)

data class Spot(val place: Place, val network: String)

/** Level of a connected phone, or null if the value isn't usable. `dbm` is RSRP for 4G and SS-RSRP for 5G. */
fun levelOf(tech: String?, dbm: Int?): Int? = when (tech) {
    "2g" -> 1
    "3g" -> 2
    "4g" -> if (dbm in -140..-43) strength(dbm!!) else null
    "5g" -> if (dbm in -156..-31) strength(dbm!!) else null
    else -> null
}

private fun strength(dbm: Int) = if (dbm >= GOOD_DBM) 3 else 2

/** Lower median: with an even number of values, the worse of the two in the middle. */
fun lowerMiddle(levels: List<Int>): Int = levels.sorted()[(levels.size - 1) / 2]

/** One level per day, so a phone left on a desk overnight counts once. */
private fun daysOf(visits: List<Visit>): Map<Long, Int> = visits.groupBy { it.day }.mapValues { (_, day) -> lowerMiddle(day.map { it.level }) }

/**
 * One vote from a phone's visits to an area on one network. Its day is the newest one with the same level. This way, an outage
 * doesn't look longer because the phone came back later and had signal.
 */
fun voteOf(visits: List<Visit>): Vote? {
    val last = visits.maxOfOrNull { it.day } ?: return null
    val recent = visits.filter { it.day > last - VISIT_DAYS }
    fun middle(some: List<Visit>): Int? = if (some.isEmpty()) null else lowerMiddle(daysOf(some).values.toList())
    val level = middle(recent)!!
    val day = daysOf(recent).filterValues { it == level }.keys.max()
    val showed5g = if (recent.any { it.showed5g }) true else null
    return Vote(day, level, middle(recent.filter { it.inside == true }), middle(recent.filter { it.inside == false }), showed5g)
}

/**
 * Whether having no signal is usual in this place. True if there were days without signal more than one week apart, which
 * core/label.js doesn't count as a single outage. Null if unknown. Bad minutes on a good day don't count.
 */
fun usuallyNone(visits: List<Visit>): Boolean? {
    val weeks = daysOf(visits).filterValues { it == 0 }.keys.map(::weekOf)
    return if (weeks.any { weeks.max() - it in 2..KEEP_WEEKS }) true else null
}

/** Week 0 starts on Monday, December 29, 1969, as in core/week.js. `day` is the number of days since January 1, 1970. */
fun weekOf(day: Long): Long = Math.floorDiv(day + 3, 7L)

/**
 * A blocked or expired SIM has no signal anywhere, so "no signal" only counts if the same SIM was on its own network within
 * 7 days before or after. `worked` has the hours since 1970 in which each SIM was.
 */
fun proven(reading: Reading, worked: Map<Int, NavigableSet<Long>>): Boolean {
    if (reading.level > 0) return true
    val hour = reading.time / HOUR_MS
    val next = worked[reading.sim]?.ceiling(hour - SIM_ALIVE_DAYS * 24) ?: return false
    return next <= hour + SIM_ALIVE_DAYS * 24
}

/**
 * Counts each minute once, because a moving phone is measured more often than one that stays in place. With two SIMs of the same
 * network, the better one counts: the other may be expired, and the phone did have that signal.
 */
fun visitsOf(readings: List<Reading>): Map<Spot, List<Visit>> =
    readings.groupBy { Spot(it.place, it.network) }.mapValues { (_, here) ->
        here.groupBy { it.time / MINUTE_MS to it.inside }.values.map { minute ->
            val levels = minute.groupBy { it.sim }.values.map { sim -> lowerMiddle(sim.map { it.level }) }
            Visit(minute.first().day, levels.max(), minute.first().inside, minute.any { it.showed5g })
        }
    }

const val MINUTE_MS = 60_000L
const val HOUR_MS = 60 * MINUTE_MS
