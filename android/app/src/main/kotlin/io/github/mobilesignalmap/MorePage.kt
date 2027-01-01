package io.github.mobilesignalmap

import android.content.Context
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun MorePage() {
    val app = LocalContext.current.app
    Page {
        item { Title(stringResource(R.string.more_title)) }
        section(R.string.never_title) { Never(app) }
        section(R.string.export_title) { Export(app) }
        section(R.string.delete_title) { Delete(app) }
        section(R.string.address_title) { Addresses(app) }
        section(R.string.limits_title) {
            val satellite = if (Build.VERSION.SDK_INT < 35) R.string.limits_satellite else null
            val lines = listOfNotNull(
                R.string.limits_sim, R.string.limits_phone, R.string.limits_refused, R.string.limits_reconnect, R.string.limits_wifi,
                R.string.limits_5g, satellite, R.string.limits_speed, R.string.limits_restart,
            )
            for (line in lines) Words(stringResource(line))
        }
        section(R.string.about_title) { About(app) }
    }
}

private fun LazyListScope.section(title: Int, content: @Composable () -> Unit) = item {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Line()
        Heading(stringResource(title))
        content()
    }
}

@Composable
private fun Never(app: App) {
    val scope = rememberCoroutineScope()
    var problem by remember { mutableStateOf<Int?>(null) }
    var busy by remember { mutableStateOf(false) }
    val places = stored(app) { app.store.never().associateWith { app.nameOfMiddle(it) } }
    Words(stringResource(R.string.never_about))
    places?.forEach { (cell, name) ->
        Column {
            Words(stringResource(R.string.never_item, name))
            LinkButton(stringResource(R.string.remove)) { scope.launch(Dispatchers.IO) { app.write { app.store.removeNever(cell) } } }
        }
    }
    BigButton(stringResource(if (busy) R.string.why_no_position else R.string.never_add_here), Modifier.fillMaxWidth(), second = true) {
        problem = if (app.phone.mayLocate) null else R.string.never_needs_permission
        if (problem != null || busy) return@BigButton
        busy = true
        scope.launch {
            val here = withContext(Dispatchers.IO) { app.phone.whereAmI()?.also { app.write { app.deletePlace(cellAt(it.latitude, it.longitude), never = true) } } }
            problem = if (here == null) R.string.never_failed else null
            busy = false
            ShareWorker.start(app)
        }
    }
    problem?.let { Note(stringResource(it), warn = true) }
}

@Composable
private fun Export(app: App) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var result by remember { mutableStateOf<Int?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { file ->
        if (file != null) scope.launch { result = withContext(Dispatchers.IO) { export(context, file) } }
    }
    Words(stringResource(R.string.export_about))
    BigButton(stringResource(R.string.export), Modifier.fillMaxWidth(), second = true) { launcher.launch("mobile-signal-map-${LocalDate.now()}.csv") }
    result?.let { Note(stringResource(it), warn = it == R.string.export_failed) }
}

private fun export(context: Context, file: Uri): Int = try {
    context.contentResolver.openOutputStream(file, "wt")!!.bufferedWriter().use { writer -> context.app.store.export(writer::write) }
    R.string.export_done
} catch (_: IOException) {
    R.string.export_failed
}

@Composable
private fun Delete(app: App) {
    val scope = rememberCoroutineScope()
    var asking by remember { mutableStateOf(false) }
    val sent = stored(app) { app.store.sent().isNotEmpty() } ?: false
    fun delete(alsoSent: Boolean): () -> Unit = { scope.launch(Dispatchers.IO) { app.write { app.deleteMeasured(alsoSent) } } }
    Words(stringResource(R.string.delete_about))
    BigButton(stringResource(R.string.delete_button), Modifier.fillMaxWidth(), second = true) { asking = true }
    if (!asking) return
    if (sent) {
        val answers = listOf(
            stringResource(R.string.delete_both) to delete(alsoSent = true),
            stringResource(R.string.delete_here) to delete(alsoSent = false),
            stringResource(R.string.cancel) to {},
        )
        Question(stringResource(R.string.delete_title), stringResource(R.string.delete_sure_sent), answers) { asking = false }
    } else {
        Sure(R.string.delete_title, R.string.delete_sure, R.string.yes_delete, delete(alsoSent = false)) { asking = false }
    }
}

@Composable
private fun Addresses(app: App) {
    val settings = app.settings
    // Reports have to be deleted on the server they were sent to, so the URL is locked until that's done.
    val locked = stored(app) { settings.sharing || app.store.sent().isNotEmpty() || app.store.toForget().isNotEmpty() } ?: return
    if (locked) Quiet(stringResource(R.string.address_locked))
    Address(R.string.address_website, R.string.address_website_about, settings.website, !locked) { app.useWebsite(it) }
    Address(R.string.address_server, R.string.address_server_about, settings.ownServer, !locked) { settings.ownServer = it }
}

@Composable
private fun Address(name: Int, about: Int, now: String, enabled: Boolean, save: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var typed by rememberSaveable { mutableStateOf(now) }
    var kept by rememberSaveable { mutableStateOf(now) }
    var result by remember { mutableStateOf<Int?>(null) }
    fun keep() {
        val address = if (typed.isBlank()) "" else webAddress(typed)
        if (address != null) {
            typed = address
            kept = address
            scope.launch(Dispatchers.IO) { save(address) }
        }
        result = if (address == null) R.string.address_wrong else R.string.address_saved
    }
    Quiet(stringResource(about))
    OutlinedTextField(
        typed,
        {
            typed = it
            result = null
        },
        Modifier.fillMaxWidth(),
        enabled,
        label = { Text(stringResource(name)) },
        isError = result == R.string.address_wrong,
        supportingText = result?.let { { Text(stringResource(it)) } },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions { keep() },
        shape = corner,
    )
    if (typed != kept) BigButton(stringResource(R.string.address_save), second = true, onClick = ::keep)
}

@Composable
private fun About(app: App) {
    var open by rememberSaveable { mutableStateOf(false) }
    Words(stringResource(R.string.about, BuildConfig.VERSION_NAME))
    Words(stringResource(R.string.about_parts))
    Words(stringResource(R.string.about_places))
    LinkButton(stringResource(if (open) R.string.licences_hide else R.string.licences_show)) { open = !open }
    if (open) for (file in app.assets.list("licences")!!) Quiet(app.assets.open("licences/$file").reader().readText())
}
