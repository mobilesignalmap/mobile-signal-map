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

    /** Barangay files from the website. Without `ask`, only files that are already on the phone are used. */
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

    /** Visits that can become votes: on known networks, and "no signal" only from SIMs that are known to work. */
    fun visits(): Map<Spot, List<Visit>> {
        val worked = store.workedHours()
        return visitsOf(store.readings(networks).filter { networks.ofId(it.network) != null && proven(it, worked) })
    }

    /** The user's measurements, latest hexagon first. */
    fun hexagons(): List<Hexagon> {
        val findings = findingsOf(store.readings(networks), store.workedHours())
        val uncounted = store.uncounted()
        return store.placesOfCells().map { (cell, places) -> Hexagon(cell, findings[cell].orEmpty(), uncounted[cell] ?: 0, places) }
    }

    /** The barangay at the center of a hexagon, or the coordinates if its files aren't on the phone. */
    fun nameOfMiddle(cell: String): String {
        val middle = h3.cellToLatLng(cell)
        val found = try { places(ask = false).find(middle.lat, middle.lng) } catch (_: IOException) { null }
        return found?.let { "${it.barangay.name}, ${it.town.name}" } ?: "%.3f, %.3f".format(Locale.ROOT, middle.lat, middle.lng)
    }

    /** Records which SIMs are on their own network right now, without the location. */
    fun noteWorkingSims() {
        try {
            for (sim in phone.sims()) {
                if (radioOf(phone.glance(sim), networks).kind == Kind.SERVICE) store.worked(sim.id, System.currentTimeMillis() / HOUR_MS)
            }
        } catch (_: SQLiteFullException) {
            return // the next app start is soon enough
        }
        store.changed()
    }

    /** Wrapper for all changes by the user. With full storage even deleting fails, and the survey page then shows why. */
    fun write(change: () -> Unit) {
        settings.full = try {
            change()
            false
        } catch (_: SQLiteFullException) {
            true
        }
        store.changed()
    }

    /** Reports can only be deleted on the server they were sent to, so another server can't be used while the old one still has some. */
    fun isElsewhere(server: String): Boolean = server != settings.server && (store.sent().isNotEmpty() || store.toForget().isNotEmpty())

    /** The user agreed to uploads after each survey. A request during one would reveal the phone's current location. */
    val maySend: Boolean get() = settings.sharing && Survey.now.value == null

    /**
     * Records votes right before they're sent. Returns false if they must not be sent, because the user has stopped sharing or
     * has deleted everything since the secret was read. Tokens from an old secret could never be deleted.
     */
    fun sending(ballots: List<Ballot>, secret: String): Boolean =
        synchronized(store) { maySend && settings.secret == secret && store.sending(ballots) }

    fun startSharing(server: String) {
        settings.server = server
        settings.sharing = true
        ShareWorker.start(this)
    }

    /** After this, only requests to delete sent votes leave the phone. */
    fun stopSharing(delete: Boolean) {
        synchronized(store) {
            settings.sharing = false
            if (delete) forgetSent()
        }
        ShareWorker.start(this)
    }

    /**
     * Deletes the measurements of one hexagon. Votes for its town and its large hexagon that included them are deleted on the
     * server too, and sent again from the remaining places if sharing is on. Call this inside write().
     */
    fun deletePlace(cell: String, never: Boolean) = synchronized(store) {
        store.forgetLater(votesFrom(cell, visits()) intersect store.sent(), settings.secret)
        if (never) store.addNever(cell) else store.deleteCell(cell)
    }

    /** Deletes all measurements on this phone, and with `alsoSent` also the votes on the server. */
    fun deleteMeasured(alsoSent: Boolean) {
        synchronized(store) {
            if (alsoSent) forgetSent()
            store.deleteMeasured()
            shapes.deleteRecursively() // the town files reveal where the phone was
        }
        ShareWorker.start(this)
    }

    private fun forgetSent() {
        store.forgetLater(store.sent(), settings.secret)
        settings.dropSecret()
    }
}

val Context.app: App get() = applicationContext as App
