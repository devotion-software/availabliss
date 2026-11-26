package dev.joeherbert.availabliss.feature.you

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.joeherbert.availabliss.core.common.UserMessage
import dev.joeherbert.availabliss.core.data.ModerationRepository
import dev.joeherbert.availabliss.core.network.ApiResult
import dev.joeherbert.availabliss.core.network.model.BlockedUser
import dev.joeherbert.availabliss.designsystem.component.AvSnackbarHost
import dev.joeherbert.availabliss.designsystem.component.AvailablissBackground
import dev.joeherbert.availabliss.designsystem.component.Avatar
import dev.joeherbert.availabliss.designsystem.component.AvatarPerson
import dev.joeherbert.availabliss.designsystem.component.EmptyState
import dev.joeherbert.availabliss.designsystem.component.ErrorBanner
import dev.joeherbert.availabliss.designsystem.component.GlassPanel
import dev.joeherbert.availabliss.designsystem.component.LoadingIndicator
import dev.joeherbert.availabliss.designsystem.component.OrbLayout
import dev.joeherbert.availabliss.designsystem.component.RowDivider
import dev.joeherbert.availabliss.designsystem.component.ScreenHeader
import dev.joeherbert.availabliss.designsystem.component.TextAction
import dev.joeherbert.availabliss.designsystem.component.UserMessageEffect
import dev.joeherbert.availabliss.designsystem.component.rememberSnackbarHostState
import dev.joeherbert.availabliss.designsystem.icon.AvIcons
import dev.joeherbert.availabliss.designsystem.theme.AvailablissPreviewTheme
import dev.joeherbert.availabliss.designsystem.theme.AvailablissTheme
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class BlockedPeopleUiState(
    /** Null until loaded. */
    val people: List<BlockedUser>? = null,
    val error: String? = null,
    /** Ids being unblocked. */
    val unblocking: Set<String> = emptySet(),
    val message: UserMessage? = null,
)

/** Settings → Blocked people: everyone you blocked, with Unblock. */
@HiltViewModel
class BlockedPeopleViewModel @Inject constructor(private val moderation: ModerationRepository) : ViewModel() {
    private val local = MutableStateFlow(BlockedPeopleUiState())

    val state: StateFlow<BlockedPeopleUiState> = combine(local, moderation.blocked) { s, people -> s.copy(people = people) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), BlockedPeopleUiState(people = moderation.blocked.value))

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            local.update { it.copy(error = null) }
            val result = moderation.refresh()
            if (result is ApiResult.Failure) local.update { it.copy(error = result.error.message) }
        }
    }

    fun unblock(person: BlockedUser) {
        if (person.id in local.value.unblocking) return
        local.update { it.copy(unblocking = it.unblocking + person.id) }
        viewModelScope.launch {
            val result = moderation.unblock(person.id)
            local.update {
                it.copy(
                    unblocking = it.unblocking - person.id,
                    message = UserMessage(
                        when (result) {
                            is ApiResult.Success -> "${person.name} is unblocked"
                            is ApiResult.Failure -> result.error.message
                        },
                    ),
                )
            }
        }
    }

    fun onMessageShown(message: UserMessage) = local.update { if (it.message?.id == message.id) it.copy(message = null) else it }
}

@Composable
fun BlockedPeopleScreen(onBack: () -> Unit, viewModel: BlockedPeopleViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    UserMessageEffect(state.message, snackbar, viewModel::onMessageShown)
    AvailablissBackground(OrbLayout.Main) {
        BlockedPeopleContent(state, onBack = onBack, onRetry = viewModel::refresh, onUnblock = viewModel::unblock)
        AvSnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).navigationBarsPadding())
    }
}

@Composable
fun BlockedPeopleContent(state: BlockedPeopleUiState, onBack: () -> Unit, onRetry: () -> Unit = {}, onUnblock: (BlockedUser) -> Unit = {}) {
    val colors = AvailablissTheme.colors
    val type = AvailablissTheme.type
    Column(
        Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        ScreenHeader(title = "Blocked people", onBack = onBack)
        Text(
            "You don't see their messages or get notifications from them. They aren't told, and you both stay in your groups.",
            style = AvailablissTheme.type.body,
            color = AvailablissTheme.colors.muted,
        )
        val people = state.people
        when {
            people == null && state.error != null -> ErrorBanner(state.error, onRetry = onRetry)
            people == null -> LoadingIndicator()
            people.isEmpty() -> EmptyState(
                title = "You haven't blocked anyone.",
                body = "To block someone, use the menu next to their name in a group's member list.",
                icon = AvIcons.Shield,
            )
            else -> {
                GlassPanel(
                    Modifier.fillMaxWidth(),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 2.dp),
                    verticalArrangement = Arrangement.Top,
                ) {
                    people.forEachIndexed { i, person ->
                        if (i > 0) RowDivider()
                        Row(
                            Modifier.fillMaxWidth().defaultMinSize(minHeight = 60.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Avatar(AvatarPerson(person.id, person.name, person.image), size = 34.dp)
                            Column(Modifier.weight(1f)) {
                                Text(person.name, style = type.bodyMedium, color = colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                person.username?.let {
                                    Text("@$it", style = type.caption.copy(fontWeight = FontWeight.Normal), color = colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                            Box(Modifier.semantics(mergeDescendants = true) { contentDescription = "Unblock ${person.name}" }) {
                                TextAction("Unblock", onClick = { onUnblock(person) }, enabled = person.id !in state.unblocking)
                            }
                        }
                    }
                }
                state.error?.let { ErrorBanner(it, onRetry = onRetry) }
            }
        }
    }
}

@Preview(widthDp = 390, heightDp = 844)
@Composable
private fun BlockedPeoplePreview() {
    AvailablissPreviewTheme {
        AvailablissBackground(OrbLayout.Main) {
            BlockedPeopleContent(
                BlockedPeopleUiState(people = listOf(BlockedUser("u1", "Alex Morgan", "alexm", null, "2026-11-20T10:00:00Z"))),
                onBack = {},
            )
        }
    }
}

@Preview(widthDp = 390, heightDp = 844)
@Composable
private fun BlockedPeopleEmptyPreview() {
    AvailablissPreviewTheme {
        AvailablissBackground(OrbLayout.Main) {
            BlockedPeopleContent(BlockedPeopleUiState(people = emptyList()), onBack = {})
        }
    }
}
