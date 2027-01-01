package io.github.mobilesignalmap

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShareTest {
    private val secret = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"
    private val day = 20816L
    private val week = weekOf(day)
    private val town = "0500506000"
    private val here = Place(cellAt(13.1391, 123.7438), "0500506012", town)
    private val there = Place(cellAt(13.1300, 123.7438), "0500506013", town) // in the same large hexagon
    private val good = listOf(Visit(day, 3, null))
    private val none = listOf(Visit(day, 0, true))
    private val visits = mapOf(Spot(here, "globe") to none, Spot(here, "smart") to good, Spot(there, "globe") to good)

    /** Fake server that returns these responses in order and records the requests. */
    private class Server(private vararg val answers: Answer?) : Outbox {
        var sharing = true
        val asked = mutableListOf<Pair<String, JSONObject>>()
        val sending = mutableListOf<Ballot>()
        val saved = mutableListOf<Ballot>()
        val refused = mutableListOf<Ballot>()
        val forgotten = mutableListOf<String>()

        fun post(path: String, body: String): Answer? = answers[asked.size].also { asked += path to JSONObject(body) }
        override fun sending(ballots: List<Ballot>) = sharing.also { if (it) sending += ballots }
        override fun answered(ballots: List<Ballot>, saved: Boolean) { (if (saved) this.saved else refused) += ballots }
        override fun forgotten(tokens: List<String>) { forgotten += tokens }
    }

    private val saved = Answer(200, """{"saved": 4}""", null)

    @Test
    fun `one visit votes for each area it lies in`() {
        val ballots = ballotsOf(visits)
        assertEquals(here.areas.toSet(), ballots.keys.filter { it.network == "smart" }.map { it.area }.toSet())
        assertEquals(Ballot(Key("ph:0500506012", "globe"), week, 0, 0, null), ballots[Key("ph:0500506012", "globe")])
        // The town has one visit with signal and one without on the same day. The lower median is the one without.
        assertEquals(0, ballots.getValue(Key("ph:$town", "globe")).level)
    }

    @Test
    fun `each request is about one place, and nothing goes twice`() {
        repeat(20) {
            val requests = requestsOf(visits, emptySet(), week)
            assertEquals(2, requests.size)
            for (request in requests) {
                val areas = request.map { it.key.area }.toSet()
                assertTrue(here.areas.containsAll(areas) || there.areas.containsAll(areas))
            }
            assertEquals(ballotsOf(visits).values.toSet(), requests.flatten().toSet())
            assertEquals(ballotsOf(visits).size, requests.flatten().size)
        }
    }

    @Test
    fun `the places are in random order`() {
        val road = (0 until 6).associate { Spot(Place(cellAt(13.0 + it / 50.0, 123.7)), "globe") to good }
        assertTrue(List(30) { requestsOf(road, emptySet(), week).map { it.first().key.area } }.distinct().size > 10)
    }

    @Test
    fun `deleting one place takes back every vote it was part of, and the rest is sent again`() {
        val globe = visits.filterKeys { it.network == "globe" } // no signal here, good signal in another part of the same town
        assertEquals(here.areas.map { Key(it, "globe") }.toSet(), votesFrom(here.cell, globe))
        assertTrue(Key("ph:$town", "globe") in votesFrom(here.cell, globe))
        assertTrue(votesFrom(cellAt(14.6, 121.0), globe).isEmpty())

        val left = globe - Spot(here, "globe")
        val stillThere = ballotsOf(globe).filterKeys { it !in votesFrom(here.cell, globe) }.values.toSet()
        val again = requestsOf(left, stillThere, week).flatten()
        assertEquals(setOf(3), again.filter { it.key.area == "ph:$town" }.map { it.level }.toSet())
    }

    @Test
    fun `only what changed is sent again, and nothing older than the server takes`() {
        val sent = ballotsOf(visits).values.toSet()
        assertTrue(requestsOf(visits, sent, week).isEmpty())
        val later = visits + (Spot(there, "globe") to listOf(Visit(day, 2, null)))
        // The town and the large hexagon keep "no signal" because of the other place.
        assertEquals(setOf("h8:${there.cell}", "ph:0500506013"), requestsOf(later, sent, week).flatten().map { it.key.area }.toSet())
        assertTrue(requestsOf(visits, emptySet(), week + KEEP_WEEKS + 1).isEmpty())
        assertFalse(requestsOf(visits, emptySet(), week + KEEP_WEEKS).isEmpty())
    }

    @Test
    fun `the request has what the server expects and no position, day or phone`() {
        val ballot = ballotsOf(visits).getValue(Key("ph:0500506012", "globe"))
        val json = JSONObject(votesJson(secret, listOf(ballot)))
        assertEquals(setOf("v", "consent", "votes"), json.keys().asSequence().toSet())
        val vote = json.getJSONArray("votes").getJSONObject(0)
        assertEquals(setOf("token", "area", "network", "kind", "week", "level", "inside", "outside", "usual"), vote.keys().asSequence().toSet())
        assertEquals("374f1d2aa17a38790e88c7f83c7b0ee1", vote.getString("token"))
        assertEquals("phone", vote.getString("kind"))
        assertEquals(0, vote.getInt("inside"))
        assertTrue(vote.isNull("outside"))
        assertTrue(vote.isNull("usual"))
        val usual = JSONObject(votesJson(secret, listOf(ballot.copy(usual = true)))).getJSONArray("votes").getJSONObject(0)
        assertEquals(true, usual.get("usual"))
    }

    @Test
    fun `5G goes along with every vote of its visit, and without it nothing is said about 5G`() {
        val ballots = ballotsOf(mapOf(Spot(here, "globe") to listOf(Visit(day, 3, null, showed5g = true)), Spot(there, "globe") to good))
        assertEquals(here.areas.toSet(), ballots.values.filter { it.showed5g == true }.map { it.key.area }.toSet())
        fun sent(ballot: Ballot) = JSONObject(votesJson(secret, listOf(ballot))).getJSONArray("votes").getJSONObject(0)
        assertEquals(true, sent(ballots.getValue(Key("ph:$town", "globe"))).get("showed5g"))
        assertFalse(sent(ballots.getValue(Key("ph:0500506013", "globe"))).has("showed5g"))
    }

    @Test
    fun `the first 5G in a place is news for the server`() {
        val sent = ballotsOf(visits).values.toSet()
        val later = visits + (Spot(there, "globe") to good + Visit(day, 3, null, showed5g = true))
        assertEquals(there.areas.toSet(), requestsOf(later, sent, week).flatten().map { it.key.area }.toSet())
    }

    @Test
    fun `no signal weeks apart is usual, and one outage is not`() {
        fun usual(vararg visits: Visit) = ballotsOf(mapOf(Spot(here, "globe") to visits.toList())).values.map { it.usual }.distinct().single()
        fun none(weeksAgo: Long) = Visit(day - 7 * weeksAgo, 0, null)
        assertEquals(true, usual(none(2), none(0)))
        assertEquals(true, usual(none(KEEP_WEEKS.toLong()), none(0)))
        assertNull("one or two weeks can be one outage", usual(none(1), none(0)))
        assertNull("what the server would have deleted does not count", usual(none(KEEP_WEEKS + 1L), none(0)))
        assertNull("a bad minute on a good day is not a day without signal", usual(none(2), Visit(day - 14, 3, null), Visit(day - 14, 3, null), none(0)))
        assertNull("nor does it matter where the vote is another level", usual(none(2), none(0), Visit(day - 1, 3, null), Visit(day - 2, 3, null), Visit(day - 3, 3, null)))
    }

    @Test
    fun `a vote is about the week that had its level`() {
        val outage = Visit(day - 21, 0, null)
        val ballot = ballotsOf(mapOf(Spot(here, "globe") to listOf(outage, Visit(day, 3, null)))).values.first()
        assertEquals(Ballot(ballot.key, week - 3, 0, null, null), ballot)
    }

    @Test
    fun `saved votes are done, and refused ones are dropped`() {
        val requests = requestsOf(visits, emptySet(), week)
        for (refusal in listOf(Answer(400, """{"error": "no", "where": "votes[0].area"}""", null), Answer(413, "", null))) {
            val server = Server(refusal, saved)
            assertEquals(null, send(secret, requests, server, server::post).trouble)
            assertEquals(requests[0], server.refused)
            assertEquals(requests[1], server.saved)
        }
    }

    @Test
    fun `nothing leaves after the owner has stopped sharing`() {
        val server = Server(saved, saved)
        val round = send(secret, requestsOf(visits, emptySet(), week), server) { path, body -> server.post(path, body).also { server.sharing = false } }
        assertEquals(null, round.trouble)
        assertEquals(1, server.asked.size)
    }

    @Test
    fun `anything else keeps the votes and stops the round`() {
        val cases = mapOf(
            null to Trouble.NO_ANSWER,
            Answer(429, "", 60) to Trouble.BUSY,
            Answer(500, "", null) to Trouble.NO_ANSWER,
            Answer(503, """{"error": "closed"}""", null) to Trouble.CLOSED,
            Answer(404, "", null) to Trouble.WRONG_ANSWER,
            Answer(200, "<html>Welcome to our Wi-Fi</html>", null) to Trouble.WRONG_ANSWER,
        )
        for ((answer, trouble) in cases) {
            val server = Server(answer, saved)
            val round = send(secret, requestsOf(visits, emptySet(), week), server, server::post)
            assertEquals(trouble, round.trouble)
            assertEquals(answer?.waitS, round.waitS)
            assertEquals(1, server.asked.size)
            assertTrue(server.saved.isEmpty() && server.refused.isEmpty())
            assertTrue("we must be able to delete what may have been saved", server.sending.isNotEmpty())
        }
    }

    @Test
    fun `deleting asks for all tokens, 500 at a time, and keeps those that did not go through`() {
        val tokens = List(1100) { "%032x".format(it) }
        val removed = Answer(200, """{"removed": 3}""", null)
        val server = Server(removed, removed, null)
        assertEquals(Trouble.NO_ANSWER, forget(tokens, server, server::post).trouble)
        assertEquals(listOf(500, 500, 100), server.asked.map { it.second.getJSONArray("tokens").length() })
        assertTrue(server.asked.all { it.first == "v1/forget" })
        assertEquals(tokens.take(1000), server.forgotten)
    }

    @Test
    fun `votes without readings behind them are deleted on the server`() {
        val sent = ballotsOf(visits).keys
        assertEquals(emptySet<Key>(), goneFrom(visits, sent))
        val left = visits - Spot(there, "globe")
        assertEquals(setOf(Key("h8:${there.cell}", "globe"), Key("ph:0500506013", "globe")), goneFrom(left, sent))
        assertEquals(sent, goneFrom(emptyMap(), sent))
    }

    @Test
    fun `reports are open only when somebody is named as responsible`() {
        fun config(server: String, name: String, email: String) = """{"server": "$server", "operator": {"name": "$name", "email": "$email"}, "hosts": ""}"""
        assertEquals(Operator("https://votes.example.org/", "Ana", "ana@example.org"), operatorOf(config("https://votes.example.org", "Ana", "ana@example.org")))
        assertNull(operatorOf(config("", "Ana", "ana@example.org")))
        assertNull(operatorOf(config("https://votes.example.org", "", "ana@example.org")))
        assertNull(operatorOf(config("https://votes.example.org", "Ana", " ")))
        assertNull(operatorOf("{}"))
    }
}
