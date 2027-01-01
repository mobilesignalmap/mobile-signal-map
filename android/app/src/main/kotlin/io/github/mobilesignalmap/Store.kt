package io.github.mobilesignalmap

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import androidx.core.database.sqlite.transaction
import java.time.Instant
import java.util.Locale
import java.util.NavigableSet
import java.util.TreeSet
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

/** One stored measurement, including the exact position. */
class Measured(val time: Long, val day: Long, val fix: Fix, val sim: Int, val home: String, val verdict: Verdict, val inside: Boolean?)

/** Database with all measurements, in the app's private storage. */
class Store(context: Context) : SQLiteOpenHelper(context, "mobile-signal-map.db", null, 1), Outbox {
    /** Increases with every change, to update the screens. */
    val changes = MutableStateFlow(0)

    override fun onConfigure(db: SQLiteDatabase) {
        db.disableWriteAheadLogging() // a WAL file would keep deleted positions for a while
        db.rawQuery("PRAGMA secure_delete = ON", null).use { it.moveToFirst() } // overwrites deleted data in the main file
    }

    override fun onCreate(db: SQLiteDatabase) {
        // barangay and town are official codes. Null means not looked up yet, '' means the position is in none.
        db.execSQL(
            """CREATE TABLE readings (id INTEGER PRIMARY KEY, time INTEGER NOT NULL, day INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
            error REAL NOT NULL, sim INTEGER NOT NULL, home TEXT NOT NULL, kind TEXT NOT NULL, code TEXT, tech TEXT, dbm INTEGER, inside INTEGER,
            cell TEXT NOT NULL, barangay TEXT, town TEXT, showed5g INTEGER NOT NULL DEFAULT 0)""",
        )
        db.execSQL("CREATE TABLE worked (sim INTEGER, hour INTEGER, PRIMARY KEY (sim, hour)) WITHOUT ROWID")
        db.execSQL("CREATE TABLE names (code TEXT PRIMARY KEY, name TEXT NOT NULL)")
        db.execSQL("CREATE TABLE never (cell TEXT PRIMARY KEY)")
        db.execSQL(
            """CREATE TABLE sent (area TEXT, network TEXT, week INTEGER NOT NULL, level INTEGER NOT NULL, inside INTEGER, outside INTEGER,
            usual INTEGER, state TEXT NOT NULL, showed5g INTEGER, PRIMARY KEY (area, network))""",
        )
        db.execSQL("CREATE TABLE forget (token TEXT PRIMARY KEY)")
    }

    override fun onUpgrade(db: SQLiteDatabase, old: Int, new: Int) = Unit // only one version so far

    fun changed() = changes.update { it + 1 }

    private fun <T> rows(sql: String, vararg args: String, read: (Cursor) -> T): List<T> =
        readableDatabase.rawQuery(sql, args).use { cursor -> buildList { while (cursor.moveToNext()) add(read(cursor)) } }

    // Measuring

    fun add(one: Measured) {
        val values = ContentValues().apply {
            put("time", one.time)
            put("day", one.day)
            put("lat", one.fix.lat)
            put("lon", one.fix.lon)
            put("error", one.fix.errorM)
            put("sim", one.sim)
            put("home", one.home)
            put("kind", one.verdict.kind.name)
            put("code", one.verdict.code)
            put("tech", one.verdict.tech)
            put("dbm", one.verdict.dbm)
            put("inside", one.inside)
            put("showed5g", one.verdict.showed5g)
            put("cell", cellAt(one.fix.lat, one.fix.lon))
        }
        writableDatabase.insertOrThrow("readings", null, values)
        changed()
    }

    /** Records that this SIM was on its own network in this hour. */
    fun worked(sim: Int, hour: Long) = writableDatabase.execSQL("INSERT OR IGNORE INTO worked VALUES (?, ?)", arrayOf<Any>(sim, hour))

    fun workedHours(): Map<Int, NavigableSet<Long>> =
        rows("SELECT sim, hour FROM worked") { it.getInt(0) to it.getLong(1) }.groupBy({ it.first }, { it.second }).mapValues { TreeSet(it.value) }

    /** Readings that count. Those on satellites or other networks are stored, but say nothing about the SIM's own network. */
    fun readings(networks: Networks): List<Reading> =
        rows("SELECT time, day, sim, home, cell, barangay, town, kind, tech, dbm, inside, showed5g FROM readings WHERE kind IN ('SERVICE', 'NONE', 'EMERGENCY')") {
            val level = if (it.getString(7) == Kind.SERVICE.name) levelOf(it.text(8), it.int(9))!! else 0
            val place = Place(it.getString(4), it.text(5)?.ifEmpty { null }, it.text(6)?.ifEmpty { null })
            val network = networks.ofCode(it.getString(3))?.id ?: it.getString(3)
            Reading(it.getLong(0), it.getLong(1), it.getInt(2), network, place, level, it.yes(10), it.yes(11) == true)
        }

    /** Number of readings per hexagon that don't count. */
    fun uncounted(): Map<String, Int> =
        rows("SELECT cell, count(*) FROM readings WHERE kind IN ('SATELLITE', 'ROAMING') GROUP BY cell") { it.getString(0) to it.getInt(1) }.toMap()

    // Names of places

    /** Looks up the barangay and town of new readings. Throws an IOException if a file is missing and can't be downloaded. */
    fun namePlaces(places: Places) {
        val nameless = rows("SELECT id, lat, lon FROM readings WHERE town IS NULL") { Triple(it.getLong(0), it.getDouble(1), it.getDouble(2)) }
        val found = LinkedHashMap<Long, Found?>()
        try {
            for ((id, lat, lon) in nameless) found[id] = places.find(lat, lon)
        } finally {
            writableDatabase.transaction {
                for ((id, place) in found) {
                    execSQL("UPDATE readings SET barangay = ?, town = ? WHERE id = ?", arrayOf<Any>(place?.barangay?.code ?: "", place?.town?.code ?: "", id))
                }
                for ((barangay, town) in found.values.filterNotNull().distinctBy { it.barangay.code }) {
                    execSQL("INSERT OR REPLACE INTO names VALUES (?, ?), (?, ?)", arrayOf(barangay.code, barangay.name, town.code, town.name))
                }
            }
            if (found.isNotEmpty()) changed()
        }
    }

    fun names(): Map<String, String> = rows("SELECT code, name FROM names") { it.getString(0) to it.getString(1) }.toMap()

    /** All hexagons with readings, latest first, with their barangay and town codes, most common first. */
    fun placesOfCells(): Map<String, List<Pair<String?, String?>>> =
        rows(
            """SELECT cell, barangay, town FROM readings JOIN (SELECT cell, max(time) AS last FROM readings GROUP BY cell) USING (cell)
            GROUP BY cell, barangay, town ORDER BY last DESC, cell, count(*) DESC""",
        ) { it.getString(0) to (it.text(1) to it.text(2)) }.groupBy({ it.first }, { it.second })

    // Places that are never measured

    fun never(): Set<String> = rows("SELECT cell FROM never ORDER BY cell") { it.getString(0) }.toSet()

    /** Stops measuring in this hexagon and deletes its readings. */
    fun addNever(cell: String) {
        writableDatabase.execSQL("INSERT OR IGNORE INTO never VALUES (?)", arrayOf(cell))
        deleteCell(cell)
    }

    fun removeNever(cell: String) {
        writableDatabase.delete("never", "cell = ?", arrayOf(cell))
        changed()
    }

    // Deleting on the phone

    fun deleteCell(cell: String) {
        writableDatabase.delete("readings", "cell = ?", arrayOf(cell))
        changed()
    }

    /** Deletes all measurements. The places that are never measured and the pending deletions on the server are kept. */
    fun deleteMeasured() {
        for (table in listOf("readings", "worked", "names", "sent")) writableDatabase.delete(table, null, null)
        writableDatabase.execSQL("VACUUM") // frees the storage
        changed()
    }

    // The server

    /** The last votes the server has accepted ("saved") or rejected ("refused"). */
    fun answered(state: String): Set<Ballot> =
        rows("SELECT area, network, week, level, inside, outside, usual, showed5g FROM sent WHERE state = ?", state) {
            Ballot(Key(it.getString(0), it.getString(1)), it.getLong(2), it.getInt(3), it.int(4), it.int(5), it.yes(6), it.yes(7))
        }.toSet()

    /** All areas and networks the server may have a vote for. */
    fun sent(): Set<Key> = rows("SELECT area, network FROM sent") { Key(it.getString(0), it.getString(1)) }.toSet()

    override fun sending(ballots: List<Ballot>): Boolean {
        for ((key, week, level, inside, outside, usual, showed5g) in ballots) {
            writableDatabase.execSQL(
                "INSERT OR REPLACE INTO sent VALUES (?, ?, ?, ?, ?, ?, ?, 'sending', ?)",
                arrayOf<Any?>(key.area, key.network, week, level, inside, outside, usual, showed5g),
            )
        }
        return true
    }

    override fun answered(ballots: List<Ballot>, saved: Boolean) {
        val state = if (saved) "saved" else "refused"
        // Not an insert, because the user may have deleted the votes while they were being sent.
        for ((key) in ballots) writableDatabase.execSQL("UPDATE sent SET state = ? WHERE area = ? AND network = ?", arrayOf(state, key.area, key.network))
        changed()
    }

    /** Saves the tokens to delete on the server and removes the areas they were for. */
    fun forgetLater(keys: Set<Key>, secret: String) {
        writableDatabase.transaction {
            for ((area, network) in keys) {
                execSQL("INSERT OR IGNORE INTO forget VALUES (?)", arrayOf(makeToken(secret, area, network)))
                delete("sent", "area = ? AND network = ?", arrayOf(area, network))
            }
        }
        changed()
    }

    fun toForget(): List<String> = rows("SELECT token FROM forget") { it.getString(0) }

    override fun forgotten(tokens: List<String>) {
        for (token in tokens) writableDatabase.delete("forget", "token = ?", arrayOf(token))
        changed()
    }

    // Export

    /** All readings as CSV lines, oldest first. */
    fun export(write: (String) -> Unit) {
        write("time_utc,latitude,longitude,error_m,sim,sim_network,registered_network,result,technology,dbm,inside,hexagon,barangay,town,showed_5g\r\n")
        val sql = "SELECT time, lat, lon, error, sim, home, code, kind, tech, dbm, inside, cell, barangay, town, showed5g FROM readings ORDER BY time, id"
        readableDatabase.rawQuery(sql, null).use {
            while (it.moveToNext()) {
                // getString() would only return six digits of a position, which can be off by 50 meters.
                val position = "%.6f,%.6f,%.1f".format(Locale.ROOT, it.getDouble(1), it.getDouble(2), it.getDouble(3))
                val inside = when (it.int(10)) { null -> "" 1 -> "yes" else -> "no" }
                val phone = (4..9).map { i -> it.text(i).orEmpty().lowercase() }
                val place = (11..13).map { i -> it.text(i).orEmpty() }
                val fields = listOf(Instant.ofEpochMilli(it.getLong(0)).toString(), position) + phone + inside + place + if (it.yes(14) == true) "yes" else ""
                write(fields.joinToString(",", postfix = "\r\n"))
            }
        }
    }
}

private fun Cursor.text(column: Int): String? = if (isNull(column)) null else getString(column)

private fun Cursor.int(column: Int): Int? = if (isNull(column)) null else getInt(column)

private fun Cursor.yes(column: Int): Boolean? = int(column)?.let { it == 1 }
