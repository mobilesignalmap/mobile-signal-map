package io.github.mobilesignalmap

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.uber.h3core.util.LatLng
import java.io.IOException
import kotlin.math.cos
import kotlin.math.min
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun PlacesPage() {
    val app = LocalContext.current.app
    val hexagons = stored(app) { app.hexagons() } ?: return
    val names = stored(app) { app.store.names() } ?: return
    val never = stored(app) { app.store.never() } ?: return

    val networks = hexagons.flatMap { it.findings }.map { it.network }.distinct().sorted()
    var network by rememberSaveable { mutableStateOf<String?>(null) }
    val shown = network.takeIf { it in networks } ?: networks.firstOrNull()
    var chosen by rememberSaveable { mutableStateOf<String?>(null) }
    val middle = chosen ?: hexagons.firstOrNull()?.cell ?: never.firstOrNull()
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()

    @Composable
    fun nameOf(hexagon: Hexagon?): String {
        val places = hexagon?.places.orEmpty()
        val (barangay, town) = places.find { !it.first.isNullOrEmpty() }
            ?: return stringResource(if (places.all { it.second == null }) R.string.no_name_yet else R.string.no_name)
        return listOfNotNull(names[barangay], names[town]).joinToString(", ")
    }

    Page(list) {
        item { Title(stringResource(R.string.places_title)) }
        if (middle == null) {
            item { Words(stringResource(R.string.places_none)) }
            return@Page
        }
        item { Quiet(stringResource(R.string.places_about)) }
        if (networks.size > 1) {
            item { Choices(networks.map { it to networkName(app, it) }, shown) { network = it } }
        }
        val here = hexagons.find { it.cell == middle }
        item {
            val description = stringResource(R.string.picture, nameOf(here))
            val findings = hexagons.associate { it.cell to it.findings.find { finding -> finding.network == shown } }
            Picture(middle, findings, never, Modifier.semantics { contentDescription = description }) { chosen = it }
        }
        item { Chosen(app, middle, nameOf(here), here, middle in never) }
        if (hexagons.any { hexagon -> hexagon.places.any { it.second == null } }) item { AddNames(app) }
        items(hexagons, key = { it.cell }) { hexagon ->
            Column(
                Modifier.clickable {
                    chosen = hexagon.cell
                    scope.launch { list.animateScrollToItem(0) }
                },
                Arrangement.spacedBy(6.dp),
            ) {
                Line()
                Big(nameOf(hexagon))
                for (finding in hexagon.findings) FindingRow(app, finding, large = false)
            }
        }
    }
}

private fun networkName(app: App, id: String) = app.networks.ofId(id)?.name ?: id

@Composable
private fun FindingRow(app: App, finding: Finding, large: Boolean) {
    val context = LocalContext.current
    LevelRow(finding.level.takeUnless { finding.unproven }, if (large) 40.dp else 24.dp) {
        Words("${networkName(app, finding.network)}: ${stringResource(if (finding.unproven) R.string.unproven else answerOf(finding.level))}")
        val last = dateOf(finding.lastDay, context)
        Quiet(if (finding.days == 1) stringResource(R.string.one_day, last) else stringResource(R.string.days, finding.days, last))
        if (finding.unproven && large) Quiet(stringResource(R.string.unproven_why))
    }
}

/** The hexagon in the middle of the picture, and what the owner can do with it. */
@Composable
private fun Chosen(app: App, cell: String, name: String, hexagon: Hexagon?, never: Boolean) {
    val scope = rememberCoroutineScope()
    var asking by remember { mutableStateOf<Int?>(null) }
    fun change(act: () -> Unit) {
        scope.launch(Dispatchers.IO) {
            app.write(act)
            ShareWorker.start(app)
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (hexagon != null) Big(name)
        hexagon?.findings?.forEach { FindingRow(app, it, large = true) }
        if (hexagon != null && hexagon.uncounted > 0) Quiet(stringResource(R.string.uncounted, hexagon.uncounted))
        if (never) Words(stringResource(R.string.never_here)) else if (hexagon == null) Words(stringResource(R.string.not_measured))
        if (never) {
            LinkButton(stringResource(R.string.never_remove)) { change { app.store.removeNever(cell) } }
        } else {
            LinkButton(stringResource(R.string.never_add)) { asking = R.string.never_add }
        }
        if (hexagon != null) {
            LinkButton(stringResource(R.string.place_delete)) { asking = R.string.place_delete }
        }
    }
    when (val title = asking) {
        R.string.never_add -> Sure(title, R.string.never_add_sure, R.string.never_add_yes, { change { app.deletePlace(cell, never = true) } }) { asking = null }
        R.string.place_delete -> Sure(title, R.string.place_delete_sure, R.string.yes_delete, { change { app.deletePlace(cell, never = false) } }) { asking = null }
    }
}

@Composable
fun Sure(title: Int, text: Int, yes: Int, act: () -> Unit, close: () -> Unit) =
    Question(stringResource(title), stringResource(text), listOf(stringResource(yes) to act, stringResource(R.string.cancel) to {}), close)

@Composable
private fun AddNames(app: App) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    if (app.settings.website.isEmpty()) return Quiet(stringResource(R.string.add_names_none))
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        BigButton(stringResource(if (busy) R.string.survey_looking else R.string.add_names), Modifier.fillMaxWidth(), second = true) {
            if (busy) return@BigButton
            busy = true
            scope.launch {
                failed = withContext(Dispatchers.IO) {
                    try {
                        app.write { app.store.namePlaces(app.places(ask = true)) }
                        false
                    } catch (_: IOException) {
                        true
                    }
                }
                busy = false
            }
        }
        if (failed) Note(stringResource(R.string.add_names_failed), warn = true)
        Quiet(stringResource(R.string.add_names_about, app.settings.website))
    }
}

private const val RINGS = 4 // hexagons on each side of the middle one

/** The hexagons around the middle one, in their real shape and place. No map is loaded for it. Never wider than the hexagons reach. */
@Composable
private fun Picture(middle: String, findings: Map<String, Finding?>, never: Set<String>, modifier: Modifier, choose: (String) -> Unit) {
    val colors = LocalColors.current
    val marks = List(4) { levelPainter(it) }
    val center = remember(middle) { h3.cellToLatLng(middle) }
    val shapes = remember(middle) { h3.gridDisk(middle, RINGS + 2).associateWith { cell -> h3.cellToBoundary(cell).map { fromCenter(it, center) } } }
    val reach = remember(middle) { shapes.getValue(middle).maxOf { it.getDistance() } * (RINGS * 1.75f) }
    Canvas(
        modifier.widthIn(max = 400.dp).fillMaxWidth().height(320.dp).clip(corner).background(colors.land).border(1.dp, colors.line, corner).pointerInput(middle) {
            detectTapGestures { tap ->
                val scale = min(size.width, size.height) / 2 / reach
                val x = (tap.x - size.width / 2) / scale
                val y = (size.height / 2 - tap.y) / scale
                choose(cellAt(center.lat + y, center.lng + x / cos(Math.toRadians(center.lat))))
            }
        },
    ) {
        val scale = min(size.width, size.height) / 2 / reach
        fun path(cell: String) = Path().apply {
            shapes.getValue(cell).forEachIndexed { i, corner ->
                val at = Offset(this@Canvas.center.x + corner.x * scale, this@Canvas.center.y - corner.y * scale)
                if (i == 0) moveTo(at.x, at.y) else lineTo(at.x, at.y)
            }
            close()
        }
        // Grey is what we do not know, as on the map of the website. What was measured lies on it in white.
        for (cell in shapes.keys) {
            drawPath(path(cell), colors.land)
            drawPath(path(cell), colors.page, style = Stroke(1.5.dp.toPx(), join = StrokeJoin.Round))
        }
        val side = 20.dp.toPx()
        for ((cell, finding) in findings) {
            if (finding == null || cell !in shapes) continue
            drawPath(path(cell), colors.page)
            drawPath(path(cell), colors.edge, style = Stroke(1.dp.toPx(), join = StrokeJoin.Round))
            if (finding.unproven) continue
            val at = path(cell).getBounds().center
            translate(at.x - side / 2, at.y - side / 2) { with(marks[finding.level]) { draw(Size(side, side), colorFilter = ColorFilter.tint(colors.ink)) } }
        }
        val dashes = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx()))
        for (cell in never) if (cell in shapes) drawPath(path(cell), colors.ink, style = Stroke(1.5.dp.toPx(), pathEffect = dashes))
        drawPath(path(middle), colors.ink, style = Stroke(3.dp.toPx(), join = StrokeJoin.Round))
    }
}

/** East and north of the center, in degrees of latitude. Good enough for a few kilometres. */
private fun fromCenter(point: LatLng, center: LatLng) =
    Offset(((point.lng - center.lng) * cos(Math.toRadians(center.lat))).toFloat(), (point.lat - center.lat).toFloat())
