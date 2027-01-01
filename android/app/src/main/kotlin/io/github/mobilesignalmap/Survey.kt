package io.github.mobilesignalmap

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.database.sqlite.SQLiteFullException
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.Executor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** What one SIM has now. waitS counts down while the state has not lasted a minute. at is in time since the phone started. */
data class SimNow(val sim: Sim, val verdict: Verdict, val waitS: Long, val at: Long)

/**
 * What the screen and the notification show. sims is null until the first one answers, and empty when there is no SIM.
 * never is true in a place the owner does not want measured.
 */
data class SurveyNow(val since: Long, val sims: List<SimNow>? = null, val errorM: Float? = null, val count: Int = 0, val never: Boolean = false)

/**
 * The survey. It runs as a foreground service, so its notification is there for as long as it measures. It starts only
 * by a tap, never by itself, also not after the phone restarts.
 */
class Survey : Service() {
    // Everything below runs on this one thread, so nothing needs a lock.
    private val thread = HandlerThread("survey")
    private val handler by lazy { Handler(thread.looper) }
    private val executor = Executor { handler.post(it) }

    private class Stored(val fix: Fix, val verdict: Verdict, val at: Long)

    private val steady = HashMap<Int, Steady>()
    private val stored = HashMap<Int, Stored>()
    private var location: Location? = null
    private var measuredAt = 0L
    private val stay = Stay()

    private val step = object : Runnable {
        override fun run() {
            handler.removeCallbacks(this)
            measure()
            handler.postDelayed(this, STEP_MS)
        }
    }

    private val listener = LocationListener { new ->
        // An exact position is better than a rough one, but only for as long as it is fresh.
        val old = location?.takeIf { it.hasAccuracy() && age(it) <= FRESH_MS }
        val exact = new.hasAccuracy() && new.accuracy <= MAX_FIX_ERROR_M
        if (old == null || exact || new.hasAccuracy() && new.accuracy <= old.accuracy) location = new
        // With the screen off the phone sleeps, and a new position wakes it. Then we measure too.
        if (SystemClock.elapsedRealtime() - measuredAt >= STEP_MS) step.run()
    }

    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, id: Int): Int {
        if (intent?.action == STOP) stopSelf() else if (state.value == null) begin()
        return START_NOT_STICKY
    }

    @SuppressLint("MissingPermission") // the screen asks for the permission before it starts the survey
    private fun begin() {
        val now = SurveyNow(System.currentTimeMillis())
        val channel = NotificationChannel(CHANNEL, getString(R.string.survey), NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        startForeground(1, notification(now), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        state.value = now // not earlier: Android closes an app that stops its service before this
        app.settings.surveying = true
        app.settings.full = false
        thread.start()
        val manager = getSystemService(LocationManager::class.java)
        val fused = if (Build.VERSION.SDK_INT >= 31) LocationManager.FUSED_PROVIDER else null
        for (provider in listOfNotNull(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, fused)) {
            if (provider in manager.allProviders) manager.requestLocationUpdates(provider, STEP_MS, 0f, executor, listener)
        }
        handler.post(step)
    }

    override fun onDestroy() {
        if (state.value != null) {
            getSystemService(LocationManager::class.java).removeUpdates(listener)
            thread.quit()
            thread.join() // so that nothing is stored or shown after the end
            app.phone.listen(emptyList(), executor)
            state.value = null
            app.settings.surveying = false
            ShareWorker.start(this)
        }
        super.onDestroy()
    }

    private fun age(location: Location) = (SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos) / 1_000_000

    @Suppress("DEPRECATION") // the newer name of isFromMockProvider came with Android 12
    private fun fix(): Fix? = location?.let {
        val ageMs = age(it)
        val error = if (it.hasAccuracy()) it.accuracy else Float.POSITIVE_INFINITY
        Fix(it.latitude, it.longitude, error, ageMs, it.isFromMockProvider, it.time + ageMs - System.currentTimeMillis())
    }

    private fun measure() {
        measuredAt = SystemClock.elapsedRealtime()
        val fix = fix()?.takeIf { it.ageMs in 0..FRESH_MS }
        val said = inside.value
        inside.compareAndSet(said, stay.update(said, fix, measuredAt)) // unless the owner taps at this very moment
        if (fix != null && cellAt(fix.lat, fix.lon) in app.store.never()) return show { it.copy(sims = null, errorM = null, never = true) }
        val sims = app.phone.sims()
        steady.keys.retainAll(sims.map { it.id }.toSet())
        app.phone.listen(sims, executor)
        show { now ->
            // An answer that did not get a new one for a while is no longer true.
            val fresh = now.sims?.filter { old -> old.sim in sims && measuredAt - old.at < GAP_MS }.orEmpty()
            now.copy(sims = if (sims.isEmpty()) emptyList() else fresh.ifEmpty { null }, errorM = fix?.errorM, never = false)
        }
        for (sim in sims) app.phone.read(sim, executor) { judge(sim, it) }
    }

    private fun judge(sim: Sim, phone: Phone) {
        val now = SystemClock.elapsedRealtime()
        val fix = fix()
        val radio = radioOf(phone, app.networks)
        val steadyMs = steady.getOrPut(sim.id) { Steady() }.update(radio, now)
        val verdict = decide(phone, fix, steadyMs, app.networks)
        try {
            // The time comes with the position, because anybody can set the phone's clock.
            val time = System.currentTimeMillis() + (fix?.takeIf { !it.fake }?.clockOffMs ?: 0)
            if (radio.kind == Kind.SERVICE) app.store.worked(sim.id, time / HOUR_MS)
            if (verdict.kind != Kind.SKIP) keep(sim, phone.home!!, verdict, fix!!, time, now)
        } catch (_: SQLiteFullException) {
            app.settings.full = true
            val text = getString(R.string.survey_full)
            getSystemService(NotificationManager::class.java).notify(2, builder(text).setAutoCancel(true).build())
            stopSelf()
        }
        show { all ->
            val others = all.sims.orEmpty().filter { it.sim.id != sim.id }
            all.copy(sims = (others + SimNow(sim, verdict, (STEADY_MS - steadyMs) / 1000, now)).sortedBy { it.sim.slot })
        }
    }

    /** A phone that lies still with nothing new to tell is stored once a minute. */
    private fun keep(sim: Sim, home: String, verdict: Verdict, fix: Fix, time: Long, now: Long) {
        val last = stored[sim.id]
        val nothingNew = last != null && metres(last.fix, fix) <= MAX_FIX_ERROR_M && last.verdict.copy(dbm = null) == verdict.copy(dbm = null)
        if (nothingNew && now - last.at < MINUTE_MS) return
        if (cellAt(fix.lat, fix.lon) in app.store.never()) return
        val day = Instant.ofEpochMilli(time).atZone(ZoneId.systemDefault()).toLocalDate().toEpochDay()
        app.store.add(Measured(time, day, fix, sim.id, home, verdict, inside.value))
        stored[sim.id] = Stored(fix, verdict, now)
        show { it.copy(count = it.count + 1) }
    }

    private fun show(change: (SurveyNow) -> SurveyNow) {
        val old = state.value ?: return
        val new = change(old)
        state.value = new
        if (notificationText(new) != notificationText(old)) getSystemService(NotificationManager::class.java).notify(1, notification(new))
    }

    private fun notificationText(now: SurveyNow): String =
        when {
            now.never -> getString(R.string.never_here)
            now.sims == null -> getString(R.string.survey_looking)
            now.sims.isEmpty() -> getString(R.string.no_sim)
            else -> now.sims.joinToString("\n") { "${it.sim.name}: ${getString(wordOf(it.verdict))}" }
        }

    private fun builder(text: String): Notification.Builder {
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
    }

    private fun notification(now: SurveyNow): Notification {
        val stop = PendingIntent.getService(this, 0, Intent(this, Survey::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
        val builder = builder(notificationText(now))
            .setContentTitle(getString(R.string.survey_running))
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, getString(R.string.survey_stop), stop).build())
        // Newer versions show it up to ten seconds late otherwise.
        if (Build.VERSION.SDK_INT >= 31) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        return builder.build()
    }

    companion object {
        private const val STOP = "stop"
        private const val CHANNEL = "survey"
        private const val STEP_MS = 10_000L

        private val state = MutableStateFlow<SurveyNow?>(null)

        /** The running survey, or null. */
        val now: StateFlow<SurveyNow?> = state

        /** What the owner says: true inside a building, false outside, null not sure. */
        val inside = MutableStateFlow<Boolean?>(null)

        fun start(context: Context) {
            inside.value = null
            context.startForegroundService(Intent(context, Survey::class.java))
        }

        fun stop(context: Context) = context.stopService(Intent(context, Survey::class.java))
    }
}
