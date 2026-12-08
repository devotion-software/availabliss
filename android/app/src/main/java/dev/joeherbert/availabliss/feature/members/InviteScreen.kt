package dev.joeherbert.availabliss.feature.members

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.joeherbert.availabliss.designsystem.component.AvBottomSheet
import dev.joeherbert.availabliss.designsystem.component.AvTextField
import dev.joeherbert.availabliss.designsystem.component.AvailablissBackground
import dev.joeherbert.availabliss.designsystem.component.ErrorBanner
import dev.joeherbert.availabliss.designsystem.component.GlassIconButton
import dev.joeherbert.availabliss.designsystem.component.GlassPanel
import dev.joeherbert.availabliss.designsystem.component.LoadingIndicator
import dev.joeherbert.availabliss.designsystem.component.OrbLayout
import dev.joeherbert.availabliss.designsystem.component.PrimaryButton
import dev.joeherbert.availabliss.designsystem.component.SecondaryButton
import dev.joeherbert.availabliss.designsystem.component.TextAction
import dev.joeherbert.availabliss.designsystem.component.BrandLogo
import dev.joeherbert.availabliss.designsystem.icon.AvIcons
import dev.joeherbert.availabliss.designsystem.theme.AvailablissPreviewTheme
import dev.joeherbert.availabliss.designsystem.theme.AvailablissTheme
import dev.joeherbert.availabliss.designsystem.theme.Shapes
import dev.joeherbert.availabliss.designsystem.theme.Spacing

/** Accept an invite from `/invite/:token`. */
@Composable
fun InviteScreen(
    onBack: () -> Unit,
    onAccepted: (String) -> Unit,
    /** Signs out (the invite is kept, and its address prefilled at sign-in). */
    onSignOut: () -> Unit = {},
    viewModel: InviteViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(state.joinedGroupId) { state.joinedGroupId?.let(onAccepted) }
    LaunchedEffect(state.declined) { if (state.declined) onBack() }
    InviteContent(
        state,
        onBack = onBack,
        onJoin = viewModel::join,
        onDecline = viewModel::decline,
        onRetry = viewModel::load,
        onSwitchAccount = {
            viewModel.rememberInviteForSignIn()
            onSignOut()
        },
    )
    if (state.askingName) {
        GroupNameSheet(state, onNameChange = viewModel::onNameChange, onUse = viewModel::useName, onKeep = viewModel::keepAccountName)
    }
}

/** After joining: how the group should see you, prefilled with your account name. Skippable (keeping it, or dismissing). */
@Composable
private fun GroupNameSheet(state: InviteUiState, onNameChange: (String) -> Unit, onUse: () -> Unit, onKeep: () -> Unit) {
    val colors = AvailablissTheme.colors
    val type = AvailablissTheme.type
    AvBottomSheet(title = "How should ${state.preview?.groupName ?: "the group"} see you?", onDismissRequest = onKeep) {
        Text(
            "You can go by a different name in this group, like a nickname. Only this group sees it, and you can change it any time in Group settings.",
            style = type.body,
            color = colors.muted,
        )
        AvTextField(
            value = state.nameDraft,
            onValueChange = onNameChange,
            placeholder = state.accountName,
            capitalization = KeyboardCapitalization.Words,
            imeAction = ImeAction.Done,
            onImeAction = onUse,
        )
        state.error?.let { ErrorBanner(it) }
        PrimaryButton(
            "Use this name",
            onUse,
            loading = state.savingName,
            enabled = state.nameDraft.isNotBlank(),
            modifier = Modifier.fillMaxWidth(),
        )
        TextAction("Keep ${state.accountName}", onKeep, enabled = !state.savingName, modifier = Modifier.align(Alignment.CenterHorizontally))
    }
}

@Composable
fun InviteContent(
    state: InviteUiState,
    onBack: () -> Unit,
    onJoin: () -> Unit,
    onRetry: () -> Unit,
    onSwitchAccount: () -> Unit = {},
    onDecline: () -> Unit = {},
) {
    val colors = AvailablissTheme.colors
    val type = AvailablissTheme.type
    AvailablissBackground(OrbLayout.SignIn) {
        Column(
            Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(Spacing.screen),
            verticalArrangement = Arrangement.spacedBy(Spacing.l),
        ) {
            GlassIconButton(AvIcons.Back, "Back", onBack)
            Spacer(Modifier.weight(1f))
            BrandLogo(72.dp, Modifier.align(Alignment.CenterHorizontally))
            when {
                state.loading -> LoadingIndicator()
                state.invalid -> GlassPanel(Modifier.fillMaxWidth(), shape = Shapes.cardLarge, contentPadding = PaddingValues(20.dp)) {
                    Text(if (state.usedUp) "This invite link has been used up" else "This invite has expired", style = type.headlineSmall, color = colors.ink)
                    Text(
                        if (state.usedUp) {
                            "As many people have joined with it as it allows. Ask whoever invited you for a fresh link."
                        } else {
                            "Invite links stop working after a while or once they've been used. Ask whoever invited you for a fresh link."
                        },
                        style = type.body,
                        color = colors.muted,
                    )
                    PrimaryButton("Back to Availabliss", onBack, height = 50.dp, shape = Shapes.control, modifier = Modifier.fillMaxWidth())
                }
                state.preview != null -> {
                    val p = state.preview
                    GlassPanel(Modifier.fillMaxWidth(), shape = Shapes.cardLarge, contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(Spacing.l)) {
                        Text("${p.inviterName} invited you to", style = type.label, color = colors.muted)
                        Text(p.groupName, style = type.displaySmall, color = colors.ink)
                        Text(
                            listOf("${p.memberCount} ${if (p.memberCount == 1) "member" else "members"}", p.expiry)
                                .filter { it.isNotBlank() }.joinToString(" · "),
                            style = type.body,
                            color = colors.muted,
                        )
                        Text(
                            "Your group only ever sees when you're busy, never what you're doing.",
                            style = type.caption,
                            color = colors.muted,
                        )
                        Spacer(Modifier.height(2.dp))
                        val invited = state.invitedOtherEmail
                        val invitedUsername = state.invitedOtherUsername
                        if (invitedUsername != null) {
                            // An invite sent by username is only for that person.
                            Text(
                                "This invite was sent to @$invitedUsername, but you're signed in as ${state.signedInEmail}. Sign in as @$invitedUsername to join.",
                                style = type.body,
                                color = colors.warnInk,
                                modifier = Modifier.fillMaxWidth().clip(Shapes.row).background(colors.warnBg).padding(12.dp),
                            )
                            PrimaryButton("Switch account", onSwitchAccount, modifier = Modifier.fillMaxWidth())
                        } else if (invited != null) {
                            // An emailed invite is only for that address.
                            Text(
                                "This invite was sent to $invited, but you're signed in as ${state.signedInEmail}. Sign in with $invited to join.",
                                style = type.body,
                                color = colors.warnInk,
                                modifier = Modifier.fillMaxWidth().clip(Shapes.row).background(colors.warnBg).padding(12.dp),
                            )
                            PrimaryButton("Sign in as $invited", onSwitchAccount, modifier = Modifier.fillMaxWidth())
                        } else {
                            PrimaryButton("Join group", onJoin, loading = state.joining, enabled = !state.declining, modifier = Modifier.fillMaxWidth())
                            // Sent to you in Activity: you can turn it down.
                            if (state.personal) {
                                SecondaryButton("Decline", onClick = onDecline, enabled = !state.joining && !state.declining, modifier = Modifier.fillMaxWidth())
                            }
                        }
                        TextAction("Not now", onBack, modifier = Modifier.align(Alignment.CenterHorizontally))
                    }
                }
            }
            state.error?.let { ErrorBanner(it, onRetry = if (state.preview == null) onRetry else null) }
            Spacer(Modifier.weight(1f))
        }
    }
}

@Preview(widthDp = 390, heightDp = 844)
@Composable
private fun InvitePreview() {
    AvailablissPreviewTheme {
        InviteContent(
            InviteUiState(loading = false, preview = InvitePreviewUi("Lake District crew", "Ana", 6, "Expires 14 Nov")),
            onBack = {},
            onJoin = {},
            onRetry = {},
        )
    }
}
