package io.github.mobilesignalmap

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import kotlin.concurrent.thread
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private enum class PageName(val title: Int) {
    SURVEY(R.string.page_survey), PLACES(R.string.page_places), SHARING(R.string.page_share), MORE(R.string.page_more)
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { Look { Pages() } }
    }

    override fun onStart() {
        super.onStart()
        thread { app.noteWorkingSims() }
        ShareWorker.start(this)
    }
}

@Composable
private fun Pages() {
    var page by rememberSaveable { mutableStateOf(PageName.SURVEY) }
    BackHandler(page != PageName.SURVEY) { page = PageName.SURVEY }
    val kept = rememberSaveableStateHolder()
    Column(Modifier.fillMaxSize().background(LocalColors.current.page).windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
        Box(Modifier.weight(1f).fillMaxWidth()) {
            kept.SaveableStateProvider(page) {
                when (page) {
                    PageName.SURVEY -> SurveyPage()
                    PageName.PLACES -> PlacesPage()
                    PageName.SHARING -> SharePage()
                    PageName.MORE -> MorePage()
                }
            }
        }
        val bottom = WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom)
        HorizontalDivider(color = LocalColors.current.line)
        Row(Modifier.fillMaxWidth().windowInsetsPadding(bottom).selectableGroup()) {
            for (name in PageName.entries) PageTab(stringResource(name.title), page == name) { page = name }
        }
    }
}

/** Something read from the database, read again whenever it changes. Null until the first time is done. */
@Composable
fun <T> stored(app: App, read: () -> T): T? {
    val changes by app.store.changes.collectAsState()
    val value by produceState<T?>(null, changes) { value = withContext(Dispatchers.IO) { read() } }
    return value
}
