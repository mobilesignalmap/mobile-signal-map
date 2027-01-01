package io.github.mobilesignalmap

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

// The look of the website: brand/brand.md, with the colours and sizes of site/css/tokens.css. The website has no dark look, so the
// colours for the dark are our own. Nothing here has a colour: the marks and the words say what a place has.

class Colors(val page: Color, val land: Color, val ink: Color, val grey: Color, val edge: Color, val line: Color)

private val day = Colors(page = Color(0xffffffff), land = Color(0xffe8eaec), ink = Color(0xff17212a), grey = Color(0xff55626d), edge = Color(0xffb3bdc4), line = Color(0xffdfe4e8))

private val evening = Colors(page = Color(0xff17212a), land = Color(0xff2b3843), ink = Color.White, grey = Color(0xffb3bdc4), edge = Color(0xff6d7a85), line = Color(0xff33414d))

val LocalColors = staticCompositionLocalOf { day }

val corner = RoundedCornerShape(8.dp)

/** One file holds all weights, so Android has to be told which one to take out of it. */
@OptIn(ExperimentalTextApi::class)
private val sans = FontFamily(
    listOf(FontWeight.Normal, FontWeight.SemiBold, FontWeight.Bold).map { Font(R.font.public_sans, it, variationSettings = FontVariation.Settings(FontVariation.weight(it.weight))) },
)

@Composable
fun Look(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val colors = if (dark) evening else day
    val base = if (dark) darkColorScheme() else lightColorScheme()
    val scheme = base.copy(
        primary = colors.ink, onPrimary = colors.page, background = colors.page, onBackground = colors.ink, surface = colors.page,
        onSurface = colors.ink, onSurfaceVariant = colors.grey, outline = colors.edge, error = colors.ink, surfaceContainerHigh = colors.page,
    )
    // A dialog and a text field of Material bring the look of their words with them.
    val letters = Typography().run {
        copy(
            headlineSmall = headlineSmall.ours(), bodyLarge = bodyLarge.ours(), bodyMedium = bodyMedium.ours(), bodySmall = bodySmall.ours(), labelLarge = labelLarge.ours(),
        )
    }
    MaterialTheme(scheme, typography = letters) {
        CompositionLocalProvider(
            LocalColors provides colors,
            LocalContentColor provides colors.ink,
            LocalTextStyle provides TextStyle(fontFamily = sans),
            content = content,
        )
    }
}

private fun TextStyle.ours() = copy(fontFamily = sans, letterSpacing = 0.sp)

/** The mark and the name, as at the top of the website. */
@Composable
fun Brand() = Row(Modifier.padding(bottom = 4.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
    // The drawing of the launcher icon has the mark in the middle, and leaves the half around it free.
    Box(Modifier.size(32.dp, 28.dp), Alignment.Center) { Icon(painterResource(R.drawable.ic_launcher_monochrome), null, Modifier.requiredSize(69.dp)) }
    Text(stringResource(R.string.full_name), fontWeight = FontWeight.Bold, fontSize = 17.sp, lineHeight = 20.sp, letterSpacing = (-0.01).em)
}

// The marks of the four levels, the same as on the website. Nobody needs a colour to tell them apart.

private val MARKS = listOf(R.drawable.level_none, R.drawable.level_calls, R.drawable.level_weak, R.drawable.level_good)

@Composable
fun levelPainter(level: Int): Painter = painterResource(MARKS[level])

/** The mark of a level, or its empty place when we do not know the level. Screen readers skip it: the words next to it always say the same. */
@Composable
private fun LevelMark(level: Int?, size: Dp) {
    if (level == null) Spacer(Modifier.size(size)) else Icon(levelPainter(level), null, Modifier.size(size))
}

// Pages and what is on them

@Composable
fun Page(state: LazyListState = rememberLazyListState(), content: LazyListScope.() -> Unit) =
    LazyColumn(state = state, contentPadding = PaddingValues(16.dp, 16.dp, 16.dp, 32.dp), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)

@Composable
fun Title(text: String) =
    Text(text, Modifier.semantics { heading() }, fontWeight = FontWeight.Bold, fontSize = 26.sp, lineHeight = 31.sp, letterSpacing = (-0.015).em)

@Composable
fun Heading(text: String) = Text(text, Modifier.padding(top = 12.dp).semantics { heading() }, fontWeight = FontWeight.Bold, fontSize = 20.sp, lineHeight = 26.sp)

@Composable
fun Big(text: String) = Text(text, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, lineHeight = 23.sp)

@Composable
fun Words(text: String, modifier: Modifier = Modifier) = Text(text, modifier, fontSize = 15.sp, lineHeight = 22.sp)

@Composable
fun Quiet(text: String, modifier: Modifier = Modifier) = Text(text, modifier, color = LocalColors.current.grey, fontSize = 13.sp, lineHeight = 19.sp)

/** Something the owner should know now. With warn it is about something that does not work. */
@Composable
fun Note(text: String, warn: Boolean = false) {
    val colors = LocalColors.current
    val bar = if (warn) 4.dp else 0.dp
    Box(Modifier.fillMaxWidth().clip(corner).background(colors.land).drawBehind { drawRect(colors.ink, size = Size(bar.toPx(), size.height)) }.padding(16.dp, 12.dp)) {
        Text(text, fontWeight = if (warn) FontWeight.SemiBold else null, fontSize = 15.sp, lineHeight = 22.sp)
    }
}

/** Between things that belong apart. */
@Composable
fun Line() = HorizontalDivider(Modifier.padding(vertical = 4.dp), color = LocalColors.current.line)

@Composable
fun BigButton(text: String, modifier: Modifier = Modifier, second: Boolean = false, onClick: () -> Unit) {
    val colors = LocalColors.current
    Box(
        modifier.clip(corner).background(if (second) colors.page else colors.ink).then(if (second) Modifier.border(1.dp, colors.edge, corner) else Modifier)
            .clickable(role = Role.Button, onClick = onClick).heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = if (second) colors.ink else colors.page, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 21.sp, textAlign = TextAlign.Center)
    }
}

@Composable
fun LinkButton(text: String, onClick: () -> Unit) =
    Box(Modifier.clickable(role = Role.Button, onClick = onClick).heightIn(min = 48.dp), Alignment.CenterStart) {
        Text(text, fontSize = 15.sp, lineHeight = 22.sp, textDecoration = TextDecoration.Underline)
    }

/** One of several answers, each on its own line. */
@Composable
fun Option(text: String, selected: Boolean, onClick: () -> Unit) {
    val colors = LocalColors.current
    Row(
        Modifier.fillMaxWidth().clip(corner).border(if (selected) 2.dp else 1.dp, if (selected) colors.ink else colors.edge, corner)
            .selectable(selected, role = Role.RadioButton, onClick = onClick).heightIn(min = 48.dp).padding(horizontal = 12.dp, vertical = 8.dp),
        Arrangement.spacedBy(10.dp),
        Alignment.CenterVertically,
    ) {
        RadioButton(selected, onClick = null)
        Words(text)
    }
}

/** The choice of a network, as on the website: side by side, and the chosen one is ink. */
@Composable
fun Choices(names: List<Pair<String, String>>, chosen: String?, choose: (String) -> Unit) {
    val colors = LocalColors.current
    FlowRow(Modifier.selectableGroup().border(1.dp, colors.edge, corner).padding(4.dp)) {
        for ((id, name) in names) {
            val color = if (id == chosen) colors.page else colors.grey
            Box(
                Modifier.clip(RoundedCornerShape(6.dp)).background(if (id == chosen) colors.ink else colors.page)
                    .selectable(id == chosen, role = Role.RadioButton) { choose(id) }.sizeIn(minWidth = 76.dp, minHeight = 48.dp).padding(horizontal = 14.dp),
                Alignment.Center,
            ) { Text(name, color = color, fontWeight = FontWeight.SemiBold, fontSize = 15.sp) }
        }
    }
}

/** The mark of a level with words next to it. */
@Composable
fun LevelRow(level: Int?, size: Dp, words: @Composable ColumnScope.() -> Unit) =
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
        LevelMark(level, size)
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp), content = words)
    }

/** A question with up to three answers. The last one is always to do nothing. */
@Composable
fun Question(title: String, text: String, answers: List<Pair<String, () -> Unit>>, close: () -> Unit) {
    AlertDialog(
        onDismissRequest = close,
        title = { Big(title) },
        text = { Words(text, Modifier.verticalScroll(rememberScrollState())) }, // with large letters the answers leave it little room
        confirmButton = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((answer, act) in answers) BigButton(answer, Modifier.fillMaxWidth(), second = true) { act(); close() }
            }
        },
        shape = RoundedCornerShape(16.dp),
        textContentColor = LocalColors.current.ink,
    )
}

/** The page switch at the bottom. The chosen page has bold words and a line above them. */
@Composable
fun RowScope.PageTab(text: String, selected: Boolean, onClick: () -> Unit) = Column(
    Modifier.weight(1f).selectable(selected, role = Role.Tab, onClick = onClick).heightIn(min = 64.dp).padding(vertical = 8.dp, horizontal = 2.dp),
    Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    Alignment.CenterHorizontally,
) {
    Box(Modifier.size(24.dp, 3.dp).background(if (selected) LocalColors.current.ink else Color.Transparent, corner))
    val weight = if (selected) FontWeight.Bold else FontWeight.SemiBold
    // With the largest letters a long word would break in the middle, so these stop growing at one and a half times.
    val density = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(density.density, minOf(density.fontScale, 1.5f))) {
        Text(text, color = if (selected) LocalColors.current.ink else LocalColors.current.grey, fontSize = 13.sp, lineHeight = 16.sp, fontWeight = weight, textAlign = TextAlign.Center)
    }
}
