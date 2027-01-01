package io.github.mobilesignalmap

import android.content.Context
import android.database.sqlite.SQLiteFullException
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.IOException
import java.time.Duration
import java.time.LocalDate

/** Deletes on the server what the owner deleted, and sends what is new. Android runs it when there is a connection. */
class ShareWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
    private val app = context.app
    private val store = app.store
    private val settings = app.settings

    // One at a time: a request to delete must not overtake the votes it is about.
    override fun doWork(): Result = synchronized(ShareWorker::class.java) {
        try {
            work(settings.server ?: return Result.success())
        } catch (_: SQLiteFullException) {
            Result.retry()
        }
    }

    private fun work(server: String): Result {
        val named = !app.maySend || settings.website.isEmpty() || namePlaces()
        val visits = app.visits()
        val secret = synchronized(store) { settings.secret.also { store.forgetLater(goneFrom(visits, store.sent()), it) } }

        val post = { path: String, body: String -> try { ask(server + path, body) } catch (_: IOException) { null } }
        var round = forget(store.toForget(), store, post)
        if (round.trouble == null && app.maySend) {
            val done = store.answered("saved") + store.answered("refused")
            round = send(secret, requestsOf(visits, done, weekOf(LocalDate.now().toEpochDay())), StopsWithOwner(secret), post)
        }

        settings.trouble = round.trouble
        store.changed()
        if (round.waitS != null) start(applicationContext, round.waitS)
        return if (round.trouble == null && named) Result.success() else Result.retry()
    }

    /** Without the barangays, the hexagons still go out, and the barangays follow later. */
    private fun namePlaces(): Boolean = try {
        store.namePlaces(app.places(ask = true))
        true
    } catch (_: IOException) {
        false
    }

    private inner class StopsWithOwner(private val secret: String) : Outbox by store {
        override fun sending(ballots: List<Ballot>) = !isStopped && app.sending(ballots, secret)
    }

    companion object {
        /** Asks for a round as soon as there is a connection, instead of one that may be waiting for its next try. */
        fun start(context: Context, waitS: Long = 0) {
            if (context.app.settings.server == null) return
            val request = OneTimeWorkRequest.Builder(ShareWorker::class.java)
                .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
                .setInitialDelay(Duration.ofSeconds(waitS))
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, Duration.ofMinutes(15))
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork("share", ExistingWorkPolicy.REPLACE, request)
        }
    }
}
