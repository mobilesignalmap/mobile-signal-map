package io.github.mobilesignalmap

import android.content.Context
import android.provider.Settings
import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

// Which words belong to which answer.

/** What a SIM has at this moment. */
@StringRes
fun wordOf(level: Int): Int = listOf(R.string.level_none, R.string.level_calls, R.string.level_weak, R.string.level_good)[level]

/** What all measurements in one place add up to. */
@StringRes
fun answerOf(level: Int): Int = listOf(R.string.answer_none, R.string.answer_calls, R.string.answer_weak, R.string.answer_good)[level]

@StringRes
fun wordOf(verdict: Verdict): Int = when (verdict.kind) {
    Kind.SERVICE -> wordOf(levelOf(verdict.tech, verdict.dbm)!!)
    Kind.NONE -> R.string.level_none
    Kind.EMERGENCY -> R.string.emergency
    Kind.ROAMING -> R.string.roaming
    Kind.SATELLITE -> R.string.satellite
    Kind.SKIP -> R.string.not_counted
}

/** The line under the word: the numbers, or the reason. */
@Composable
fun detailOf(now: SimNow): String? {
    val verdict = now.verdict
    return when (verdict.kind) {
        Kind.SERVICE -> {
            val tech = if (verdict.showed5g && verdict.tech == "4g") "4G + 5G" else verdict.tech!!.uppercase()
            verdict.dbm?.let { stringResource(R.string.measured_with, tech, it) } ?: tech
        }
        Kind.NONE -> null
        Kind.EMERGENCY -> stringResource(R.string.emergency_why)
        Kind.ROAMING -> stringResource(R.string.roaming_why)
        Kind.SATELLITE -> stringResource(R.string.satellite_why)
        Kind.SKIP -> when (verdict.why!!) {
            Why.AIRPLANE -> stringResource(R.string.why_airplane)
            Why.NO_PERMISSION -> stringResource(R.string.why_no_permission)
            Why.ROUGH_ONLY -> stringResource(R.string.why_rough_only)
            Why.LOCATION_OFF -> stringResource(R.string.why_location_off)
            Why.SIM_NOT_READY -> stringResource(R.string.why_sim_not_ready)
            Why.RADIO_OFF -> stringResource(R.string.why_radio_off)
            Why.BY_HAND -> stringResource(R.string.why_by_hand)
            Why.UNKNOWN -> stringResource(R.string.why_unknown)
            Why.REFUSED -> stringResource(R.string.why_refused)
            Why.OTHER_CALL -> stringResource(R.string.why_other_call)
            Why.WAIT -> stringResource(R.string.why_wait, now.waitS)
            Why.NO_POSITION -> stringResource(R.string.why_no_position)
            Why.FAKE_POSITION -> stringResource(R.string.why_fake_position)
            Why.BAD_POSITION -> stringResource(R.string.why_bad_position, MAX_FIX_ERROR_M)
            Why.WRONG_CLOCK -> stringResource(R.string.why_wrong_clock)
            Why.OLD_READING -> stringResource(R.string.why_old_reading)
        }
    }
}

/** The page of Android's settings where the owner can change it, if there is one. */
fun settingFor(why: Why?): String? = when (why) {
    Why.AIRPLANE -> Settings.ACTION_AIRPLANE_MODE_SETTINGS
    Why.NO_PERMISSION, Why.ROUGH_ONLY -> Settings.ACTION_APPLICATION_DETAILS_SETTINGS
    Why.LOCATION_OFF -> Settings.ACTION_LOCATION_SOURCE_SETTINGS
    Why.BY_HAND -> Settings.ACTION_NETWORK_OPERATOR_SETTINGS
    Why.WRONG_CLOCK -> Settings.ACTION_DATE_SETTINGS
    else -> null
}

@StringRes
fun wordOf(trouble: Trouble): Int = when (trouble) {
    Trouble.CLOSED -> R.string.trouble_closed
    Trouble.BUSY -> R.string.trouble_busy
    Trouble.NO_ANSWER -> R.string.trouble_no_answer
    Trouble.WRONG_ANSWER -> R.string.trouble_wrong_answer
}

/** All words here are English, so dates and times are too: as the phone writes them if it speaks English. */
val Context.english: Locale get() = resources.configuration.locales[0].takeIf { it.language == "en" } ?: Locale.ENGLISH

fun dateOf(day: Long, context: Context): String =
    LocalDate.ofEpochDay(day).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(context.english))
