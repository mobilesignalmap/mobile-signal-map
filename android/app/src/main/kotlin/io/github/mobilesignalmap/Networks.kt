package io.github.mobilesignalmap

import org.json.JSONArray
import org.json.JSONObject

// Which network does a SIM belong to? Works on the country files in networks/, which the build puts into the app.

data class Network(val id: String, val name: String, val codes: Set<String>)

/** "51502", "515-02" and "515 02" all become "515-02". The zero matters, so codes stay text. */
fun plmn(code: String?): String? =
    Regex("""(\d{3})[- ]?(\d{2,3})""").matchEntire(code ?: "")?.destructured?.let { (country, network) -> "$country-$network" }

class Networks(countries: List<JSONObject>) {
    private val all = countries.flatMap { country ->
        country.getJSONArray("networks").objects().map { Network(it.getString("id"), it.getString("name"), it.getJSONArray("codes").texts().toSet()) }
    }
    private val satellites = countries.flatMap { it.optJSONArray("satellite")?.texts() ?: emptyList() }.toSet()

    fun ofCode(code: String?): Network? = all.find { plmn(code) in it.codes }

    fun ofId(id: String): Network? = all.find { it.id == id }

    fun isSatellite(code: String?): Boolean = plmn(code) in satellites

    /** Two codes can be one network: Smart uses 515-03 and 515-05. */
    fun same(a: String, b: String): Boolean = plmn(a) == plmn(b) || ofCode(a) != null && ofCode(a) == ofCode(b)
}

fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }

fun JSONArray.texts(): List<String> = List(length()) { getString(it) }
