package io.github.mobilesignalmap

import org.json.JSONArray
import org.json.JSONObject

// What goes to the server, and what has to be deleted there. docs/reports.md has the server's side of this.

const val CONSENT = 2 // goes up when the text the owner agrees to changes
const val FORGET_AT_ONCE = 500 // the server takes no more in one request

data class Key(val area: String, val network: String)

/**
 * One vote as we send it. level, inside and outside are 0 to 3; inside and outside may be unknown. usual is true when the
 * phone had no signal there weeks before either. showed5g is true or null, as in Vote.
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

/** One vote for each area and network, from all visits there. */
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
 * The votes the server does not have yet, as requests. Each request is about one place, and the places are in random
 * order, so the requests do not tell the way the phone went.
 */
fun requestsOf(visits: Map<Spot, List<Visit>>, sent: Set<Ballot>, thisWeek: Long): List<List<Ballot>> {
    val waiting = ballotsOf(visits).filterValues { it !in sent && it.week >= thisWeek - KEEP_WEEKS }.toMutableMap()
    return visits.keys.groupBy({ it.place }, { it.network }).entries.shuffled().mapNotNull { (place, networks) ->
        networks.flatMap { network -> place.areas.mapNotNull { waiting.remove(Key(it, network)) } }.ifEmpty { null }
    }
}

/** What we sent once and no longer have a reason for, because the owner deleted the readings. */
fun goneFrom(visits: Map<Spot, List<Visit>>, sent: Set<Key>): Set<Key> = sent - ballotsOf(visits).keys

/** Every vote that the readings of one hexagon are part of, also those for its town and its large hexagon. */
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
            .apply { if (ballot.showed5g == true) put("showed5g", true) } // left out otherwise: we never say "no 5G"
    }
    return JSONObject().put("v", 1).put("consent", CONSENT).put("votes", JSONArray(votes)).toString()
}

/** What the phone remembers about the server. */
interface Outbox {
    /**
     * Before a request leaves, because the server may save the votes and its answer may still get lost. False means that
     * the owner has stopped sharing.
     */
    fun sending(ballots: List<Ballot>): Boolean

    /** The server has them, or refused them. Either way they are not sent again until they change. */
    fun answered(ballots: List<Ballot>, saved: Boolean)

    fun forgotten(tokens: List<String>)
}

enum class Trouble { CLOSED, BUSY, NO_ANSWER, WRONG_ANSWER }

/** How a round of requests ended. trouble is null when all went through. */
class Round(val trouble: Trouble?, val waitS: Long? = null)

/** Sends requests one after the other. post gives the server's answer, or null when there was none. */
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

/** Who runs the server, from the website's config.json. */
data class Operator(val server: String, val name: String, val email: String)

/** Null when reports are not open: no server yet, or nobody named as responsible for it. */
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
    else -> Round(Trouble.WRONG_ANSWER) // not a Mobile Signal Map server, or another version of it
}
