package io.github.mobilesignalmap

import android.content.Context
import androidx.core.content.edit

/** What the owner chose, and the few things the app has to remember. Kept on this phone only. */
class Settings(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    private fun get(name: String) = prefs.getString(name, null)
    private fun set(name: String, value: String?) = prefs.edit { putString(name, value) }

    /** Where the names and shapes of places come from. Empty when there is none. */
    var website: String
        get() = get("website") ?: BuildConfig.WEBSITE
        set(value) = set("website", value)

    /** A server the owner typed. Empty means: the one the website names. */
    var ownServer: String
        get() = get("ownServer") ?: ""
        set(value) = set("ownServer", value)

    /** The server the owner agreed to. Votes and deletions go there and nowhere else. */
    var server: String?
        get() = get("server")
        set(value) = set("server", value)

    /** Off until the owner agrees, and off again when the text they agreed to changes. */
    var sharing: Boolean
        get() = prefs.getInt("consent", 0) == CONSENT
        set(value) = prefs.edit { putInt("consent", if (value) CONSENT else 0) }

    /** Makes the tokens. It never leaves the phone. */
    val secret: String
        get() = get("secret") ?: newSecret().also { set("secret", it) }

    /** After this the phone is a stranger to the server. */
    fun dropSecret() = set("secret", null)

    var trouble: Trouble?
        get() = get("trouble")?.let { Trouble.valueOf(it) }
        set(value) = set("trouble", value?.name)

    /** True from the start of a survey to its proper end. If it is still true later, the survey was cut off. */
    var surveying: Boolean
        get() = prefs.getBoolean("surveying", false)
        set(value) = prefs.edit { putBoolean("surveying", value) }

    /** The phone's storage was full, so a survey stopped or a change could not be kept. */
    var full: Boolean
        get() = prefs.getBoolean("full", false)
        set(value) = prefs.edit { putBoolean("full", value) }
}
