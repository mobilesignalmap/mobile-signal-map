package io.github.mobilesignalmap

import android.content.Context
import androidx.core.content.edit

/** Settings and app state, stored only on this phone. */
class Settings(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    private fun get(name: String) = prefs.getString(name, null)
    private fun set(name: String, value: String?) = prefs.edit { putString(name, value) }

    /** URL of the website with the place names and borders. Empty if there is none. */
    var website: String
        get() = get("website") ?: BuildConfig.WEBSITE
        set(value) = set("website", value)

    /** Server entered by the user. If empty, the website's server is used. */
    var ownServer: String
        get() = get("ownServer") ?: ""
        set(value) = set("ownServer", value)

    /** Server the user agreed to. Votes and deletions are only sent there. */
    var server: String?
        get() = get("server")
        set(value) = set("server", value)

    /** Off until the user agrees, and off again when the consent text changes. */
    var sharing: Boolean
        get() = prefs.getInt("consent", 0) == CONSENT
        set(value) = prefs.edit { putInt("consent", if (value) CONSENT else 0) }

    /** Used to create the tokens. Never leaves the phone. */
    val secret: String
        get() = get("secret") ?: newSecret().also { set("secret", it) }

    /** After this, the server can't link the phone to its earlier votes. */
    fun dropSecret() = set("secret", null)

    var trouble: Trouble?
        get() = get("trouble")?.let { Trouble.valueOf(it) }
        set(value) = set("trouble", value?.name)

    /** True during a survey. If it's still true later, the survey was interrupted. */
    var surveying: Boolean
        get() = prefs.getBoolean("surveying", false)
        set(value) = prefs.edit { putBoolean("surveying", value) }

    /** True if a survey stopped or a change failed because the storage was full. */
    var full: Boolean
        get() = prefs.getBoolean("full", false)
        set(value) = prefs.edit { putBoolean("full", value) }
}
