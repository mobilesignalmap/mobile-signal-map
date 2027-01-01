package io.github.mobilesignalmap

import java.io.File
import java.time.LocalDate
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/** Checks the examples in spec/vectors.json, which the JavaScript in core/ has to match too. */
class VectorsTest {
    private val spec = JSONObject(File("../../spec/vectors.json").readText())

    private fun each(name: String, check: (JSONObject) -> Unit) = spec.getJSONArray(name).objects().also { assert(it.isNotEmpty()) }.forEach(check)

    private fun JSONObject.intOrNull(name: String) = if (isNull(name)) null else getInt(name)

    private fun JSONObject.yesOrNull(name: String) = if (isNull(name)) null else getBoolean(name)

    @Test
    fun `the numbers are the same`() {
        val rules = spec.getJSONObject("rules")
        val ours = mapOf(
            "GOOD_DBM" to GOOD_DBM, "KEEP_WEEKS" to KEEP_WEEKS, "VISIT_DAYS" to VISIT_DAYS,
            "MAX_FIX_ERROR_M" to MAX_FIX_ERROR_M, "SIM_ALIVE_DAYS" to SIM_ALIVE_DAYS,
        )
        for ((name, value) in ours) assertEquals(name, rules.getInt(name), value)
        assertEquals(listOf("none", "calls", "weak", "good"), rules.getJSONArray("LEVELS").texts())
    }

    @Test
    fun weeks() = each("weeks") {
        assertEquals(it.getLong("week"), weekOf(LocalDate.parse(it.getString("date")).toEpochDay()))
    }

    @Test
    fun areas() = each("areas") {
        assertEquals(it.getJSONArray("areas").texts(), Place(cellAt(it.getDouble("lat"), it.getDouble("lon"))).areas)
    }

    @Test
    fun tokens() = each("tokens") {
        assertEquals(it.getString("token"), makeToken(it.getString("secret"), it.getString("area"), it.getString("network")))
    }

    @Test
    fun levels() = each("levels") {
        assertEquals(it.toString(), it.intOrNull("level"), levelOf(it.getString("tech"), it.intOrNull("dbm")))
    }

    @Test
    fun votes() = each("votes") { example ->
        val visits = example.getJSONArray("visits").objects().map {
            Visit(it.getLong("day"), it.getInt("level"), it.yesOrNull("inside"), it.yesOrNull("showed5g") == true)
        }
        val vote = example.getJSONObject("vote")
        assertEquals(
            example.toString(),
            Vote(vote.getLong("day"), vote.getInt("level"), vote.intOrNull("inside"), vote.intOrNull("outside"), vote.yesOrNull("showed5g")),
            voteOf(visits),
        )
    }
}
