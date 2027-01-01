package io.github.mobilesignalmap

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.Manifest.permission.POST_NOTIFICATIONS
import android.Manifest.permission.READ_PHONE_STATE
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import java.text.DateFormat
import java.util.Date
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun SurveyPage() {
    val context = LocalContext.current
    val app = context.app
    val now by Survey.now.collectAsState()

    // Permissions and settings can change while the owner is in Android's settings.
    var visits by remember { mutableIntStateOf(0) }
    LifecycleResumeEffect(Unit) {
        visits++
        onPauseOrDispose {}
    }
    var asking by rememberSaveable { mutableStateOf(false) }
    val ready = remember(visits) { app.phone.mayLocate && app.phone.mayReadPhone }
    val silent = remember(visits) { Build.VERSION.SDK_INT >= 33 && !has(context, POST_NOTIFICATIONS) }

    val survey = now
    Page {
        item { Brand() }
        item { Title(stringResource(R.string.survey_title)) }
        when {
            survey != null -> running(survey, context, silent)
            asking && !ready -> permissions(context) { granted ->
                visits++
                if (granted) Survey.start(context)
            }
            else -> stopped(app, ready, visits) { if (ready) Survey.start(context) else asking = true }
        }
    }
}

private fun LazyListScope.stopped(app: App, ready: Boolean, visits: Int, start: () -> Unit) {
    item { Words(stringResource(R.string.survey_about)) }
    if (app.settings.surveying) item { Note(stringResource(R.string.survey_cut)) }
    if (app.settings.full) item { Note(stringResource(R.string.survey_full), warn = true) }
    item { BigButton(stringResource(R.string.survey_start), Modifier.fillMaxWidth(), onClick = start) }
    item { Quiet(stringResource(if (app.settings.sharing) R.string.survey_shared else R.string.survey_private)) }
    item { Quiet(stringResource(R.string.survey_battery)) }
    if (ready) {
        item { Heading(stringResource(R.string.your_sims)) }
        item {
            val sims by produceState<List<Sim>?>(null, visits) { value = withContext(Dispatchers.IO) { app.phone.sims() } }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                sims?.forEach { Words(it.name) }
                sims?.let { Quiet(stringResource(if (it.isEmpty()) R.string.no_sim else R.string.one_sim)) }
            }
        }
    }
}

private fun LazyListScope.running(now: SurveyNow, context: Context, silent: Boolean) {
    val sims = now.sims
    when {
        now.never -> item { Note(stringResource(R.string.never_here)) }
        sims == null -> item { Words(stringResource(R.string.survey_looking)) }
        sims.isEmpty() -> item { Note(stringResource(R.string.no_sim), warn = true) }
        else -> items(sims, key = { it.sim.id }) { SimRow(it) }
    }
    item {
        Column {
            val since = DateFormat.getTimeInstance(DateFormat.SHORT, context.english).format(Date(now.since))
            Words(stringResource(R.string.survey_count, now.count, since))
            now.errorM?.let { Quiet(stringResource(R.string.survey_position, it.toInt())) }
        }
    }
    if (positionHiddenWithScreenOff(context)) item { Note(stringResource(R.string.battery_saver), warn = true) }
    if (silent) item { Note(stringResource(R.string.no_notifications)) }
    item { BigButton(stringResource(R.string.survey_stop), Modifier.fillMaxWidth()) { Survey.stop(context) } }
    item {
        val inside by Survey.inside.collectAsState()
        Column(Modifier.selectableGroup(), Arrangement.spacedBy(8.dp)) {
            Heading(stringResource(R.string.where_are_you))
            for ((word, value) in listOf(R.string.inside to true, R.string.outside to false, R.string.not_sure to null)) {
                Option(stringResource(word), inside == value) { Survey.inside.value = value }
            }
            Quiet(stringResource(R.string.inside_about))
        }
    }
}

@Composable
private fun SimRow(now: SimNow) {
    val context = LocalContext.current
    val verdict = now.verdict
    val level = when (verdict.kind) {
        Kind.SERVICE -> levelOf(verdict.tech, verdict.dbm)
        Kind.NONE, Kind.EMERGENCY -> 0
        else -> null
    }
    LevelRow(level, 40.dp) {
        Quiet(now.sim.name)
        Big(stringResource(wordOf(verdict)))
        detailOf(now)?.let { Words(it) }
        settingFor(verdict.why)?.let { LinkButton(stringResource(R.string.open_setting)) { open(context, it) } }
    }
}

private fun LazyListScope.permissions(context: Context, done: (Boolean) -> Unit) {
    item { Heading(stringResource(R.string.ask_title)) }
    item { Asked(R.string.ask_location, R.string.ask_location_why) }
    item { Asked(R.string.ask_phone, R.string.ask_phone_why) }
    if (Build.VERSION.SDK_INT >= 33) item { Asked(R.string.ask_notifications, R.string.ask_notifications_why) }
    item {
        var asked by rememberSaveable { mutableStateOf(false) }
        val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            asked = true
            done(context.app.phone.run { mayLocate && mayReadPhone })
        }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (asked) {
                val rough = has(context, ACCESS_COARSE_LOCATION) && !context.app.phone.mayLocate
                Note(stringResource(if (rough) R.string.ask_missing_rough else R.string.ask_missing), warn = true)
            }
            BigButton(stringResource(R.string.ask_continue), Modifier.fillMaxWidth()) {
                val notifications = if (Build.VERSION.SDK_INT >= 33) POST_NOTIFICATIONS else null
                launcher.launch(listOfNotNull(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION, READ_PHONE_STATE, notifications).toTypedArray())
            }
            if (asked) {
                Quiet(stringResource(R.string.ask_settings))
                BigButton(stringResource(R.string.open_app_settings), Modifier.fillMaxWidth(), second = true) {
                    open(context, Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                }
            }
        }
    }
}

@Composable
private fun Asked(what: Int, why: Int) = Column {
    Big(stringResource(what))
    Words(stringResource(why))
}

private fun has(context: Context, permission: String) = context.checkSelfPermission(permission) == PERMISSION_GRANTED

private fun positionHiddenWithScreenOff(context: Context): Boolean {
    val power = context.getSystemService(PowerManager::class.java)
    return power.isPowerSaveMode && power.locationPowerSaveMode !in listOf(PowerManager.LOCATION_MODE_NO_CHANGE, PowerManager.LOCATION_MODE_FOREGROUND_ONLY)
}

fun open(context: Context, setting: String) {
    val intent = Intent(setting)
    if (setting == Settings.ACTION_APPLICATION_DETAILS_SETTINGS) intent.data = Uri.fromParts("package", context.packageName, null)
    try {
        context.startActivity(intent)
    } catch (_: ActivityNotFoundException) {
        context.startActivity(Intent(Settings.ACTION_SETTINGS))
    }
}
