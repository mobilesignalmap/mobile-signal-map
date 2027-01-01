package io.github.mobilesignalmap

import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.Manifest.permission.READ_PHONE_STATE
import android.content.Intent
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Tests when votes are allowed to leave the phone. No server is set, so nothing is sent. */
class AppTest {
    private val phone = InstrumentationRegistry.getInstrumentation()
    private val app = phone.targetContext.app
    private val ballots = listOf(Ballot(Key("ph:0500506012", "globe"), 2974, 3, null, null))

    @Before
    @After
    fun forgetEverything() {
        app.settings.sharing = false
        app.settings.server = null
        app.store.deleteMeasured()
        app.store.forgotten(app.store.toForget())
        app.store.close() // StoreTest deletes the file
    }

    @Test
    fun votesOfAnOldSecretStayHere() {
        app.settings.sharing = true
        val secret = app.settings.secret
        assertTrue(app.sending(ballots, secret))
        app.deleteMeasured(alsoSent = true) // while the upload is waiting for a response
        assertFalse(app.sending(ballots, secret))
        assertTrue(app.store.sent().isEmpty())
        assertEquals(listOf(makeToken(secret, "ph:0500506012", "globe")), app.store.toForget())
    }

    @Test
    fun nothingGoesToANewServerBeforeTheOldOneIsEmpty() {
        assertFalse(app.isElsewhere("https://new.example.org/"))
        app.settings.server = "https://old.example.org/"
        app.store.sending(ballots)
        assertTrue(app.isElsewhere("https://new.example.org/"))
        assertFalse(app.isElsewhere("https://old.example.org/"))
        app.store.forgetLater(app.store.sent(), app.settings.secret)
        assertTrue("asked, but not deleted yet", app.isElsewhere("https://new.example.org/"))
        app.store.forgotten(app.store.toForget())
        assertFalse(app.isElsewhere("https://new.example.org/"))
    }

    @Test
    fun deletingOnePlaceForgetsItsTownToo() {
        val cell = cellAt(13.1391, 123.7438)
        val time = System.currentTimeMillis()
        val fix = Fix(13.1391, 123.7438, 5f, 0, false, 0)
        app.store.add(Measured(time, time / 86_400_000, fix, 1, "515-02", Verdict(Kind.SERVICE, tech = "4g", dbm = -90), null))
        app.store.worked(1, time / HOUR_MS)
        val votes = ballotsOf(app.visits()).values.toList()
        assertTrue(votes.size >= 2)
        app.store.sending(votes)
        app.deletePlace(cell, never = false)
        assertTrue(app.store.sent().isEmpty())
        assertEquals(votes.size, app.store.toForget().size)
        assertTrue(app.visits().isEmpty())
    }

    @Test
    fun nothingIsSentDuringASurvey() {
        for (permission in listOf(ACCESS_FINE_LOCATION, READ_PHONE_STATE)) phone.uiAutomation.grantRuntimePermission(app.packageName, permission)
        app.settings.sharing = true
        assertTrue(app.maySend)
        val screen = phone.startActivitySync(Intent(app, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        Survey.start(app)
        waitFor(running = true)
        assertFalse(app.maySend)
        assertFalse(app.sending(ballots, app.settings.secret))
        Survey.stop(app)
        waitFor(running = false)
        assertTrue(app.maySend)
        screen.finish()
    }

    private fun waitFor(running: Boolean) {
        val end = System.currentTimeMillis() + 10_000
        while ((Survey.now.value != null) != running) {
            assertTrue("the survey did not change in time", System.currentTimeMillis() < end)
            Thread.sleep(50)
        }
    }
}
