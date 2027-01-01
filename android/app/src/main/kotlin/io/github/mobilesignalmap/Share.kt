package io.github.mobilesignalmap

import org.json.JSONArray
import org.json.JSONObject

// Builds the requests to send and delete votes. docs/reports.md describes the server's side.

const val CONSENT = 2 // increase when the consent text changes
const val FORGET_AT_ONCE = 500 // server limit per request

data class Key(val area: String, val network: String)

/**
 * One vote as it's sent. `level`, `inside` and `outside` are 0 to 3, and the last two can be null. `usual` is true if the phone
 * also had no signal there weeks earlier. `showed5g` is true or null, as in Vote.
 */
data class Ballot(
    val key: Key,
    val week: Long,
    val level: Int,
    val inside: Int?,
    val outside: Int?,
    val usual: Boolean? = null,
    val showed5g: Boolean? = null,
)

/** Combines all visits into one vote per area and network. */
fun ballotsOf(visits: Map<Spot, List<Visit>>): Map<Key, Ballot> {
    val perArea = HashMap<Key, MutableList<Visit>>()
    for ((spot, list) in visits) for (area in spot.place.areas) perArea.getOrPut(Key(area, spot.network)) { mutableListOf() } += list
    return perArea.mapValues { (key, list) ->
        val vote = voteOf(list)!!
        val usual = if (vote.level == 0) usuallyNone(list) else null
        Ballot(key, weekOf(vote.day), vote.level, vote.inside, vote.outside, usual, vote.showed5g)
    }
}

/**
 * Requests for the votes the server doesn't have yet. Each one is about a single place, and the places are in random order, so
 * the requests don't reveal the phone's route.
 */
fun requestsOf(visits: Map<Spot, List<Visit>>, sent: Set<Ballot>, thisWeek: Long): List<List<Ballot>> {
    val waiting = ballotsOf(visits).filterValues { it !in sent && it.week >= thisWeek - KEEP_WEEKS }.toMutableMap()
    return visits.keys.groupBy({ it.place }, { it.network }).entries.shuffled().mapNotNull { (place, networks) ->
        networks.flatMap { network -> place.areas.mapNotNull { waiting.remove(Key(it, network)) } }.ifEmpty { null }
    }
}

/** Sent votes that no longer have any readings, because the user deleted them. */
fun goneFrom(visits: Map<Spot, List<Visit>>, sent: Set<Key>): Set<Key> = sent - ballotsOf(visits).keys

/** All votes that include readings of a hexagon, including those for its town and its large hexagon. */
fun votesFrom(cell: String, visits: Map<Spot, List<Visit>>): Set<Key> =
    visits.keys.filter { it.place.cell == cell }.flatMap { (place, network) -> place.areas.map { Key(it, network) } }.toSet()

fun votesJson(secret: String, ballots: List<Ballot>): String {
    val votes = ballots.map { ballot ->
        JSONObject()
            .put("token", makeToken(secret, ballot.key.area, ballot.key.network))
            .put("area", ballot.key.area)
            .put("network", ballot.key.network)
            .put("kind", "phone")
            .put("week", ballot.week)
            .put("level", ballot.level)
            .put("inside", ballot.inside ?: JSONObject.NULL)
            .put("outside", ballot.outside ?: JSONObject.NULL)
            .put("usual", ballot.usual ?: JSONObject.NULL)
            .apply { if (ballot.showed5g == true) put("showed5g", true) } // left out otherwise, because "no 5G" is never reported
    }
    return JSONObject().put("v", 1).put("consent", CONSENT).put("votes", JSONArray(votes)).toString()
}

/** Keeps track of what the server has. */
interface Outbox {
    /**
     * Called before a request is sent, because the server can save the votes even if its response is lost. Returns false if the
     * user has stopped sharing.
     */
    fun sending(ballots: List<Ballot>): Boolean

    /** The server has saved or rejected these votes. Either way, they aren't sent again until they change. */
    fun answered(ballots: List<Ballot>, saved: Boolean)

    fun forgotten(tokens: List<String>)
}

enum class Trouble { CLOSED, BUSY, NO_ANSWER, WRONG_ANSWER }

/** Result of a round of requests. `trouble` is null if all succeeded. */
class Round(val trouble: Trouble?, val waitS: Long? = null)

/** Sends the requests in order. `post` returns the server's response, or null if there was none. */
fun send(secret: String, requests: List<List<Ballot>>, outbox: Outbox, post: (path: String, body: String) -> Answer?): Round {
    for (ballots in requests) {
        if (!outbox.sending(ballots)) break
        val answer = post("v1/votes", votesJson(secret, ballots))
        val saved = answer.says("saved")
        if (saved || answer?.status == 400 || answer?.status == 413) outbox.answered(ballots, saved) else return trouble(answer)
    }
    return Round(null)
}

fun forget(tokens: List<String>, outbox: Outbox, post: (path: String, body: String) -> Answer?): Round {
    for (some in tokens.chunked(FORGET_AT_ONCE)) {
        val answer = post("v1/forget", JSONObject().put("tokens", JSONArray(some)).toString())
        if (answer.says("removed")) outbox.forgotten(some) else return trouble(answer)
    }
    return Round(null)
}

/** Operator of the server, from the website's config.json. */
data class Operator(val server: String, val name: String, val email: String)

/** Returns null if reports aren't open, because the server or the operator is missing. */
fun operatorOf(config: String): Operator? {
    val json = JSONObject(config)
    val person = json.optJSONObject("operator") ?: return null
    val operator = Operator(webAddress(json.optString("server")) ?: return null, person.optString("name").trim(), person.optString("email").trim())
    return operator.takeIf { it.name.isNotEmpty() && it.email.isNotEmpty() }
}

private fun Answer?.says(word: String) = this?.status == 200 && runCatching { JSONObject(body).has(word) }.getOrDefault(false)

private fun trouble(answer: Answer?) = when (answer?.status) {
    null -> Round(Trouble.NO_ANSWER)
    429 -> Round(Trouble.BUSY, answer.waitS)
    503 -> Round(Trouble.CLOSED, answer.waitS)
    in 500..599 -> Round(Trouble.NO_ANSWER, answer.waitS)
    else -> Round(Trouble.WRONG_ANSWER) // a different server, or an incompatible version
}
