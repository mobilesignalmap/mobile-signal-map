package io.github.mobilesignalmap

import android.app.Application
import android.content.Context
import android.database.sqlite.SQLiteFullException
import java.io.File
import java.io.IOException
import java.util.Locale
import org.json.JSONObject

class App : Application() {
    val settings by lazy { Settings(this) }
    val store by lazy { Store(this) }
    val networks by lazy { Networks(assets.list("")!!.filter { it.endsWith(".json") }.map { JSONObject(assets.open(it).reader().readText()) }) }
    val phone by lazy { PhoneReader(this, networks) }
    private val shapes by lazy { File(filesDir, "places") }

    /** The files of the website that say where each barangay is. Without ask, only those we already have. */
    fun places(ask: Boolean): Places = Places(shapes, if (ask && settings.website.isNotEmpty()) ::fromWebsite else null)

    fun fromWebsite(path: String): String {
        val answer = ask(settings.website + path)
        if (answer.status != 200) throw IOException("$path answered ${answer.status}")
        return answer.body
    }

    fun useWebsite(address: String) {
        settings.website = address
        shapes.deleteRecursively()
    }

    /** What we may vote with: on networks we know, and without "no signal" from a SIM that has not shown that it works. */
    fun visits(): Map<Spot, List<Visit>> {
        val worked = store.workedHours()
        return visitsOf(store.readings(networks).filter { networks.ofId(it.network) != null && proven(it, worked) })
    }

    /** The owner's own list, the latest hexagon first. */
    fun hexagons(): List<Hexagon> {
        val findings = findingsOf(store.readings(networks), store.workedHours())
        val uncounted = store.uncounted()
        return store.placesOfCells().map { (cell, places) -> Hexagon(cell, findings[cell].orEmpty(), uncounted[cell] ?: 0, places) }
    }

    /** The barangay in the middle of a hexagon, or its position when we do not have the files for a name. */
    fun nameOfMiddle(cell: String): String {
        val middle = h3.cellToLatLng(cell)
        val found = try { places(ask = false).find(middle.lat, middle.lng) } catch (_: IOException) { null }
        return found?.let { "${it.barangay.name}, ${it.town.name}" } ?: "%.3f, %.3f".format(Locale.ROOT, middle.lat, middle.lng)
    }

    /** Remembers which SIMs are on their own network now. It says nothing about where. */
    fun noteWorkingSims() {
        try {
            for (sim in phone.sims()) {
                if (radioOf(phone.glance(sim), networks).kind == Kind.SERVICE) store.worked(sim.id, System.currentTimeMillis() / HOUR_MS)
            }
        } catch (_: SQLiteFullException) {
            return // the next time the app opens is soon enough
        }
        store.changed()
    }

    /** For everything the owner changes. A full phone cannot even delete; the survey page then says why. */
    fun write(change: () -> Unit) {
        settings.full = try {
            change()
            false
        } catch (_: SQLiteFullException) {
            true
        }
        store.changed()
    }

    /** Reports can be deleted only where they were sent. So nothing goes to another server while some are left on the old one. */
    fun isElsewhere(server: String): Boolean = server != settings.server && (store.sent().isNotEmpty() || store.toForget().isNotEmpty())

    /** The owner agreed to "after each survey". During one, a request would tell the server where the phone is now. */
    val maySend: Boolean get() = settings.sharing && Survey.now.value == null

    /**
     * Notes votes just before they leave. False when they must not: the owner has stopped sharing, or has deleted everything
     * since the secret was read. Tokens from an old secret could never be deleted.
     */
    fun sending(ballots: List<Ballot>, secret: String): Boolean =
        synchronized(store) { maySend && settings.secret == secret && store.sending(ballots) }

    fun startSharing(server: String) {
        settings.server = server
        settings.sharing = true
        ShareWorker.start(this)
    }

    /** Nothing leaves the phone after this, except the request to delete what was sent. */
    fun stopSharing(delete: Boolean) {
        synchronized(store) {
            settings.sharing = false
            if (delete) forgetSent()
        }
        ShareWorker.start(this)
    }

    /**
     * Deletes what was measured in one hexagon. Its town and large hexagon may keep a vote from other places, but not one that
     * this place was part of. So the server forgets those as well, and gets them again when sharing is on. For use in write().
     */
    fun deletePlace(cell: String, never: Boolean) = synchronized(store) {
        store.forgetLater(votesFrom(cell, visits()) intersect store.sent(), settings.secret)
        if (never) store.addNever(cell) else store.deleteCell(cell)
    }

    /** Deletes everything measured on this phone. alsoSent: on the server too. */
    fun deleteMeasured(alsoSent: Boolean) {
        synchronized(store) {
            if (alsoSent) forgetSent()
            store.deleteMeasured()
            shapes.deleteRecursively() // the towns in there tell where the phone was
        }
        ShareWorker.start(this)
    }

    private fun forgetSent() {
        store.forgetLater(store.sent(), settings.secret)
        settings.dropSecret()
    }
}

val Context.app: App get() = applicationContext as App
