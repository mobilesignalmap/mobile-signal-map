package io.github.mobilesignalmap

import java.util.NavigableSet

// The owner's own list: what this phone measured, one hexagon at a time.

/** One network in one hexagon. unproven: all we have is "no signal", and nothing shows yet that the SIM works. */
data class Finding(val network: String, val level: Int, val days: Int, val lastDay: Long, val unproven: Boolean)

/** One hexagon. places are the barangay and town codes seen in it: null means nobody looked yet, empty means none. */
data class Hexagon(val cell: String, val findings: List<Finding>, val uncounted: Int, val places: List<Pair<String?, String?>>)

fun findingsOf(readings: List<Reading>, worked: Map<Int, NavigableSet<Long>>): Map<String, List<Finding>> =
    readings.groupBy { it.place.cell }.mapValues { (_, here) ->
        here.groupBy { it.network }.toSortedMap().map { (network, some) ->
            val counted = some.filter { proven(it, worked) }
            val visits = visitsOf(counted.ifEmpty { some }.map { it.copy(place = Place(it.place.cell)) }).values.single()
            val vote = voteOf(visits)!!
            Finding(network, vote.level, visits.map { it.day }.distinct().size, visits.maxOf { it.day }, unproven = counted.isEmpty())
        }
    }
