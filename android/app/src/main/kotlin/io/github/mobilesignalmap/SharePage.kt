package io.github.mobilesignalmap

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONException

/** What the sharing page says about the server. */
private class Shared(val saved: Int, val waiting: Int, val refused: Int, val deleting: Int, val anySent: Boolean)

@Composable
fun SharePage() {
    val app = LocalContext.current.app
    val scope = rememberCoroutineScope()
    var reading by rememberSaveable { mutableStateOf(false) }
    val shared = stored(app) {
        val saved = app.store.answered("saved")
        val refused = app.store.answered("refused")
        val waiting = if (app.settings.sharing) requestsOf(app.visits(), saved + refused, weekOf(LocalDate.now().toEpochDay())).size else 0
        Shared(places(saved), waiting, places(refused), app.store.toForget().size, app.store.sent().isNotEmpty())
    }
    fun change(act: () -> Unit) {
        scope.launch(Dispatchers.IO) { app.write(act) }
    }

    Page {
        item { Title(stringResource(R.string.share_title)) }
        val state = shared ?: return@Page
        when {
            app.settings.sharing -> sharing(app, state, ::change)
            reading -> consent(app, no = { reading = false }) { server ->
                reading = false
                change { app.startSharing(server) }
            }
            else -> notSharing(app, state, ::change) { reading = true }
        }
    }
}

/** Every place has one small hexagon, so counting those counts places. */
private fun places(ballots: Set<Ballot>) = ballots.map { it.key.area }.filter { it.startsWith("h8:") }.distinct().size

private fun LazyListScope.sharing(app: App, state: Shared, change: (() -> Unit) -> Unit) {
    item { Words(stringResource(R.string.share_on)) }
    item { Counts(app, state) }
    item {
        var asking by remember { mutableStateOf(false) }
        BigButton(stringResource(R.string.share_stop), Modifier.fillMaxWidth(), second = true) {
            if (state.anySent) asking = true else change { app.stopSharing(delete = false) }
        }
        if (asking) {
            val answers = listOf(
                stringResource(R.string.share_stop_delete) to { change { app.stopSharing(delete = true) } },
                stringResource(R.string.share_stop_keep) to { change { app.stopSharing(delete = false) } },
                stringResource(R.string.cancel) to {},
            )
            Question(stringResource(R.string.share_stop), stringResource(R.string.share_stop_text), answers) { asking = false }
        }
    }
}

private fun LazyListScope.notSharing(app: App, state: Shared, change: (() -> Unit) -> Unit, read: () -> Unit) {
    item { Words(stringResource(R.string.share_off)) }
    item { Words(stringResource(R.string.share_why)) }
    if (app.settings.website.isEmpty() && app.settings.ownServer.isEmpty()) {
        item { Note(stringResource(R.string.share_no_server)) }
    } else {
        item { BigButton(stringResource(R.string.share_read), Modifier.fillMaxWidth(), onClick = read) }
    }
    if (state.anySent || state.deleting > 0) item { Counts(app, state) }
    if (state.anySent) {
        item {
            var asking by remember { mutableStateOf(false) }
            BigButton(stringResource(R.string.share_delete), Modifier.fillMaxWidth(), second = true) { asking = true }
            if (asking) {
                Sure(R.string.share_delete, R.string.share_delete_sure, R.string.yes_delete, { change { app.stopSharing(delete = true) } }) { asking = false }
            }
        }
    }
}

@Composable
private fun Counts(app: App, state: Shared) = Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    if (state.saved > 0 || app.settings.sharing) Words(stringResource(R.string.share_sent, state.saved))
    if (state.waiting > 0) Words(stringResource(R.string.share_waiting, state.waiting))
    if (state.refused > 0) Words(stringResource(R.string.share_refused, state.refused))
    if (state.deleting > 0) Words(stringResource(R.string.share_deleting, state.deleting))
    if (state.waiting + state.deleting > 0) app.settings.trouble?.let { Note(stringResource(wordOf(it))) }
}

/** Who gets the reports, as far as we know yet. */
private sealed interface Who {
    data object Loading : Who
    data object Offline : Who
    data object Nobody : Who
    data object Elsewhere : Who
    class Known(val operator: Operator) : Who
    class OwnServer(val server: String) : Who
}

private fun LazyListScope.consent(app: App, no: () -> Unit, yes: (server: String) -> Unit) {
    item {
        var tries by remember { mutableIntStateOf(0) }
        val who by produceState<Who>(Who.Loading, tries) {
            value = Who.Loading
            value = withContext(Dispatchers.IO) { whoRuns(app) }
        }
        when (val now = who) {
            Who.Loading -> Words(stringResource(R.string.share_loading))
            Who.Offline -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Note(stringResource(R.string.share_offline), warn = true)
                BigButton(stringResource(R.string.retry), Modifier.fillMaxWidth()) { tries++ }
            }
            Who.Nobody -> Note(stringResource(R.string.share_closed))
            Who.Elsewhere -> Note(stringResource(R.string.share_elsewhere), warn = true)
            is Who.Known -> Consent(stringResource(R.string.consent_who, now.operator.name, now.operator.email)) { yes(now.operator.server) }
            is Who.OwnServer -> Consent(stringResource(R.string.consent_who_own, now.server)) { yes(now.server) }
        }
    }
    item { BigButton(stringResource(R.string.consent_no), Modifier.fillMaxWidth(), second = true, onClick = no) }
}

private fun whoRuns(app: App): Who {
    val own = app.settings.ownServer
    if (own.isNotEmpty()) return if (app.isElsewhere(own)) Who.Elsewhere else Who.OwnServer(own)
    return try {
        val operator = operatorOf(app.fromWebsite("config.json"))
        when {
            operator == null -> Who.Nobody
            app.isElsewhere(operator.server) -> Who.Elsewhere
            else -> Who.Known(operator)
        }
    } catch (_: IOException) {
        Who.Offline
    } catch (_: JSONException) {
        Who.Offline
    }
}

private fun browse(context: Context, address: String) =
    try {
        context.startActivity(Intent(Intent.ACTION_VIEW, address.toUri()))
    } catch (_: ActivityNotFoundException) {
        // A phone without a browser. The page of the app already says what matters.
    }

@Composable
private fun Consent(responsible: String, yes: () -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
    var agreed by rememberSaveable { mutableStateOf(false) }
    var missing by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val website = context.app.settings.website
    Heading(stringResource(R.string.consent_title))
    for (line in listOf(R.string.consent_place, R.string.consent_what, R.string.consent_code, R.string.consent_not)) Words(stringResource(line))
    Heading(stringResource(R.string.consent_when_title))
    val seen = listOf(
        R.string.consent_when, R.string.consent_address, R.string.consent_count, R.string.consent_website, R.string.consent_public, R.string.consent_keep,
    )
    for (line in seen) Words(stringResource(line))
    Words(responsible)
    Words(stringResource(R.string.consent_rights))
    if (website.isNotEmpty()) LinkButton(stringResource(R.string.consent_more)) { browse(context, website + "privacy.html") }
    Row(
        Modifier.fillMaxWidth().clip(corner).border(1.dp, LocalColors.current.edge, corner).toggleable(agreed, role = Role.Checkbox) { agreed = it }.padding(12.dp),
        Arrangement.spacedBy(12.dp),
        Alignment.CenterVertically,
    ) {
        Checkbox(agreed, onCheckedChange = null)
        Words(stringResource(R.string.consent_yes))
    }
    if (missing && !agreed) Note(stringResource(R.string.consent_missing), warn = true)
    BigButton(stringResource(R.string.consent_start), Modifier.fillMaxWidth()) { if (agreed) yes() else missing = true }
}
