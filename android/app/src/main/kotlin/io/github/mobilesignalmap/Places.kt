package io.github.mobilesignalmap

import java.io.File
import java.io.IOException
import java.time.Duration
import java.time.Instant
import kotlin.math.cos
import kotlin.math.hypot
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

// Which barangay is a position in? Worked out on the phone, from the website's files, in the same way as site/js/places.js.

private const val COAST_KM = 0.5 // borders are drawn a little simpler than the coast, so a pier may lie just outside
private const val KM_PER_DEGREE = 111.2

/** A box around something, in degrees. */
class Box(private val west: Double, private val south: Double, private val east: Double, private val north: Double) {
    /** Is the position inside, or within half a kilometre? */
    fun near(lat: Double, lon: Double): Boolean {
        val up = COAST_KM / KM_PER_DEGREE
        val side = up / cos(Math.toRadians(lat))
        return lon in west - side..east + side && lat in south - up..north + up
    }
}

class Town(val code: String, val name: String, val box: Box)

/** rings are lists of longitude, latitude, longitude, latitude and so on. A hole is a ring too. */
class Barangay(val code: String, val name: String, private val rings: List<DoubleArray>) {
    val box = Box(rings.minOf { it.every(0).min() }, rings.minOf { it.every(1).min() }, rings.maxOf { it.every(0).max() }, rings.maxOf { it.every(1).max() })

    /** Kilometres from a position to this shape; 0 inside it. Good enough for a few kilometres. */
    fun distance(lat: Double, lon: Double): Double {
        val eastKm = KM_PER_DEGREE * cos(Math.toRadians(lat))
        var nearest = Double.POSITIVE_INFINITY
        var inside = false
        for (ring in rings) {
            for (i in 2 until ring.size step 2) {
                // The position is at 0, 0, and x and y are kilometres from it.
                val ax = (ring[i - 2] - lon) * eastKm
                val ay = (ring[i - 1] - lat) * KM_PER_DEGREE
                val bx = (ring[i] - lon) * eastKm
                val by = (ring[i + 1] - lat) * KM_PER_DEGREE
                if (ay > 0 != by > 0 && ax - ay * (bx - ax) / (by - ay) > 0) inside = !inside
                val length = (bx - ax) * (bx - ax) + (by - ay) * (by - ay)
                val along = if (length > 0) (-(ax * (bx - ax) + ay * (by - ay)) / length).coerceIn(0.0, 1.0) else 0.0
                nearest = minOf(nearest, hypot(ax + along * (bx - ax), ay + along * (by - ay)))
            }
        }
        return if (inside) 0.0 else nearest
    }

    private fun DoubleArray.every(start: Int) = (start until size step 2).map { this[it] }
}

/** People say "Lipa City"; the official list has "City of Lipa". The same as in site/js/place.js. */
private fun everyday(name: String) = if (name == "City of Manila") "Manila" else name.replace(Regex("^City of (.+)$"), "$1 City")

data class Found(val barangay: Barangay, val town: Town)

/** dir keeps the files. load gets one from the website, or fails with IOException; it is null when we must not ask. */
class Places(private val dir: File, private val load: ((path: String) -> String)?) {
    private val open = HashMap<String, List<Barangay>>()

    private val towns: List<Town> by lazy {
        val file = File(dir, "towns.json")
        val old = Instant.ofEpochMilli(file.lastModified()) < Instant.now() - Duration.ofDays(30)
        if (load != null && old) {
            try {
                val fresh = json(load("data/ph/towns.json"))
                if (file.exists() && json(file.readText()).get("edition") != fresh.get("edition")) File(dir, "town").deleteRecursively()
                keep(file, fresh)
            } catch (error: IOException) {
                if (!file.exists()) throw error // an old list is better than none
            }
        }
        if (!file.exists()) throw IOException("no list of towns")
        val json = json(file.readText())
        val provinces = json.getJSONArray("provinces").texts()
        json.getJSONArray("towns").arrays().map { town ->
            val (west, south, east, north) = List(4) { town.getJSONArray(3).getDouble(it) }
            Town(town.getString(0), "${everyday(town.getString(1))}, ${provinces[town.getInt(2)]}", Box(west, south, east, north))
        }
    }

    /** The barangay around a position, or the nearest one within half a kilometre. Null when there is none. */
    fun find(lat: Double, lon: Double): Found? =
        towns.filter { it.box.near(lat, lon) }
            .flatMap { town -> barangays(town.code).filter { it.box.near(lat, lon) }.map { Found(it, town) to it.distance(lat, lon) } }
            .filter { it.second < COAST_KM }
            .minByOrNull { it.second }?.first

    private fun barangays(town: String): List<Barangay> = open.getOrPut(town) {
        val file = File(dir, "town/$town.json")
        if (!file.exists()) keep(file, json((load ?: throw IOException("no shapes of town $town"))("data/ph/town/$town.json")))
        val json = json(file.readText())
        val names = json.getJSONArray("barangays").objects().associate { it.getString("code") to it.getString("name") }
        json.getJSONObject("shapes").getJSONArray("features").objects().map { feature ->
            val code = feature.getString("id")
            Barangay(code, names.getValue(code), ringsOf(feature.getJSONObject("geometry")))
        }
    }

    private fun ringsOf(geometry: JSONObject): List<DoubleArray> {
        val coordinates = geometry.getJSONArray("coordinates")
        val polygons = if (geometry.getString("type") == "Polygon") listOf(coordinates) else coordinates.arrays()
        return polygons.flatMap { it.arrays() }.map { ring ->
            DoubleArray(ring.length() * 2) { i -> ring.getJSONArray(i / 2).getDouble(i % 2) }
        }
    }

    /** The login page of a public Wi-Fi is not a file of ours. */
    private fun json(text: String): JSONObject =
        try {
            JSONObject(text)
        } catch (error: JSONException) {
            throw IOException("not JSON", error)
        }

    /** Written to a second file first, so that a full or switched-off phone never leaves half a file behind. */
    private fun keep(file: File, json: JSONObject) {
        file.parentFile!!.mkdirs()
        val part = File(file.path + ".part")
        part.writeText(json.toString())
        if (!part.renameTo(file)) throw IOException("could not keep ${file.name}")
    }
}

private fun JSONArray.arrays(): List<JSONArray> = List(length()) { getJSONArray(it) }
