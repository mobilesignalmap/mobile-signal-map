package io.github.mobilesignalmap

import java.io.File
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class PlacesTest {
    @get:Rule
    val folder = TemporaryFolder()

    // Two towns side by side near 13 N, 123 E. The first has a barangay with a hole, and the hole is another barangay.
    // One degree is about 111 km, so 0.01 is about 1.1 km.
    private fun square(west: Double, south: Double, east: Double, north: Double) = "[[$west,$south],[$east,$south],[$east,$north],[$west,$north],[$west,$south]]"

    private fun town(code: String, vararg shapes: Triple<String, String, String>) = """{"code": "$code", "name": "T", "province": "P",
        "barangays": [${shapes.joinToString { """{"code": "${it.first}", "name": "Barangay ${it.first.takeLast(1)}"}""" }}],
        "shapes": {"type": "FeatureCollection", "features": [${shapes.joinToString { """{"type": "Feature", "id": "${it.first}", "properties": {},
            "geometry": {"type": "${it.second}", "coordinates": ${it.third}}}""" }}]}}"""

    private val website = mutableMapOf(
        "data/ph/towns.json" to """{"edition": "3Q 2026", "provinces": ["Albay", "Sorsogon"], "towns": [
            ["0500506000", "City of Legazpi", 0, [123.0, 13.0, 123.1, 13.1], []], ["0506201000", "Barcelona", 1, [123.1, 13.0, 123.2, 13.1], []]]}""",
        "data/ph/town/0500506000.json" to town(
            "0500506000",
            Triple("0500506001", "Polygon", "[${square(123.0, 13.0, 123.1, 13.1)}, ${square(123.04, 13.04, 123.06, 13.06)}]"),
            Triple("0500506002", "Polygon", "[${square(123.04, 13.04, 123.06, 13.06)}]"),
        ),
        "data/ph/town/0506201000.json" to town(
            "0506201000",
            Triple("0506201001", "MultiPolygon", "[[${square(123.1, 13.0, 123.15, 13.1)}], [${square(123.18, 13.0, 123.2, 13.1)}]]"),
        ),
    )
    private val asked = mutableListOf<String>()

    private fun load(path: String): String {
        asked += path
        return website[path] ?: throw IOException("offline")
    }

    private fun places(online: Boolean = true) = Places(folder.root, if (online) ::load else null)

    private fun Found?.codes() = this?.let { it.barangay.code to it.town.code }

    @Test
    fun `finds the barangay, also in a hole and in the second part of a shape`() {
        val places = places()
        assertEquals("0500506001" to "0500506000", places.find(13.02, 123.02).codes())
        assertEquals("0500506002" to "0500506000", places.find(13.05, 123.05).codes())
        assertEquals("0506201001" to "0506201000", places.find(13.05, 123.19).codes())
        val found = places.find(13.05, 123.05)!!
        assertEquals("Barangay 2" to "Legazpi City, Albay", found.barangay.name to found.town.name)
    }

    @Test
    fun `the nearest barangay counts up to half a kilometre from the shore, and no further`() {
        assertEquals("0500506001" to "0500506000", places().find(12.997, 123.02).codes()) // about 330 m south
        assertNull(places().find(12.994, 123.02)) // about 670 m south
        assertNull(places().find(-6.2, 106.8))
    }

    @Test
    fun `keeps the files, asks only for the towns nearby, and works without a connection after that`() {
        places().find(13.02, 123.02)
        assertEquals(listOf("data/ph/towns.json", "data/ph/town/0500506000.json"), asked)
        website.clear()
        assertEquals("0500506001" to "0500506000", places(online = false).find(13.02, 123.02).codes())
        assertThrows(IOException::class.java) { places(online = false).find(13.05, 123.19) }
        assertEquals(2, asked.size)
    }

    @Test
    fun `a new edition of the codes replaces the old shapes`() {
        places().find(13.02, 123.02)
        File(folder.root, "towns.json").setLastModified(0)
        website["data/ph/towns.json"] = website.getValue("data/ph/towns.json").replace("3Q 2026", "4Q 2026")
        asked.clear()
        places().find(13.02, 123.02)
        assertEquals(listOf("data/ph/towns.json", "data/ph/town/0500506000.json"), asked)
    }

    @Test
    fun `an old list still works when the website does not answer`() {
        places().find(13.02, 123.02)
        File(folder.root, "towns.json").setLastModified(0)
        website.clear()
        assertEquals("0500506001" to "0500506000", places().find(13.02, 123.02).codes())
    }

    @Test
    fun `the login page of a public wifi is not kept`() {
        website["data/ph/towns.json"] = "<html>Welcome</html>"
        assertThrows(IOException::class.java) { places().find(13.02, 123.02) }
        assertEquals(emptyList<String>(), folder.root.list()!!.toList())
    }
}
