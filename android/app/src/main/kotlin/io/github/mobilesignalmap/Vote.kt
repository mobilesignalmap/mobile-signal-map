package io.github.mobilesignalmap

import java.util.NavigableSet

// From readings to one vote for each area and network. The rules are those of core/vote.js. Only usuallyNone() is not in
// there, because on the website people say themselves what is usual.

/** What was measured. Only readings that count come this far; level is 0 (no signal) to 3 (good). */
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

/** One phone for a minute in one place. inside is null when the owner did not say. showed5g: at least one of its SIMs showed 5G. */
data class Visit(val day: Long, val level: Int, val inside: Boolean?, val showed5g: Boolean = false)

/** showed5g is true or null, never false: a phone without 5G says nothing about 5G in that place. */
data class Vote(val day: Long, val level: Int, val inside: Int?, val outside: Int?, val showed5g: Boolean? = null)

data class Spot(val place: Place, val network: String)

/** Level of a connected phone, or null: do not use it. dbm is RSRP for 4G and SS-RSRP for 5G. */
fun levelOf(tech: String?, dbm: Int?): Int? = when (tech) {
    "2g" -> 1
    "3g" -> 2
    "4g" -> if (dbm in -140..-43) strength(dbm!!) else null
    "5g" -> if (dbm in -156..-31) strength(dbm!!) else null
    else -> null
}

private fun strength(dbm: Int) = if (dbm >= GOOD_DBM) 3 else 2

/** The lower middle: with an even number of values, the worse of the two middle ones. */
fun lowerMiddle(levels: List<Int>): Int = levels.sorted()[(levels.size - 1) / 2]

/** The visits of one day become one level, so a phone left on a desk all night counts once. */
private fun daysOf(visits: List<Visit>): Map<Long, Int> = visits.groupBy { it.day }.mapValues { (_, day) -> lowerMiddle(day.map { it.level }) }

/**
 * One vote from one phone's visits to one area on one network. The day of the vote is the newest day that had its level.
 * A phone that lost signal in one outage and later came back once must not make that outage look longer.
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
 * Is it usually like this there? True when the phone had days without signal in weeks that are more than one apart, which
 * core/label.js no longer takes for one outage. Null when the phone cannot tell. A bad minute on a good day says nothing.
 */
fun usuallyNone(visits: List<Visit>): Boolean? {
    val weeks = daysOf(visits).filterValues { it == 0 }.keys.map(::weekOf)
    return if (weeks.any { weeks.max() - it in 2..KEEP_WEEKS }) true else null
}

/** Week 0 starts on Monday 29 December 1969, as in core/week.js. day is a day number, with 0 for 1 January 1970. */
fun weekOf(day: Long): Long = Math.floorDiv(day + 3, 7L)

/**
 * A SIM that is blocked or expired has no signal anywhere. So "no signal" counts only if the same SIM was on its own
 * network within 7 days before or after. worked has the hours (since 1970) in which each SIM was.
 */
fun proven(reading: Reading, worked: Map<Int, NavigableSet<Long>>): Boolean {
    if (reading.level > 0) return true
    val hour = reading.time / HOUR_MS
    val next = worked[reading.sim]?.ceiling(hour - SIM_ALIVE_DAYS * 24) ?: return false
    return next <= hour + SIM_ALIVE_DAYS * 24
}

/**
 * Each minute counts once. A phone on the move is measured more often than one that lies still, and must not weigh more. With
 * two SIMs of one network the better one counts: the other may be expired, and this phone did have that signal.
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
