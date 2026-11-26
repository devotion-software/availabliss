package dev.joeherbert.availabliss.feature.report

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.joeherbert.availabliss.core.network.model.ReportReason
import dev.joeherbert.availabliss.designsystem.component.AvBottomSheet
import dev.joeherbert.availabliss.designsystem.component.AvTextField
import dev.joeherbert.availabliss.designsystem.component.ErrorBanner
import dev.joeherbert.availabliss.designsystem.component.GlassPanel
import dev.joeherbert.availabliss.designsystem.component.PrimaryButton
import dev.joeherbert.availabliss.designsystem.component.RowDivider
import dev.joeherbert.availabliss.designsystem.component.ToggleRow
import dev.joeherbert.availabliss.designsystem.component.UserMessageEffect
import dev.joeherbert.availabliss.designsystem.icon.AvIcons
import dev.joeherbert.availabliss.designsystem.theme.AvailablissPreviewTheme
import dev.joeherbert.availabliss.designsystem.theme.AvailablissTheme
import dev.joeherbert.availabliss.designsystem.theme.Shapes

/**
 * The report sheet while [viewModel] has one open, and "Thanks for reporting…" in [snackbar]
 * once it's sent. Screens open it with [ReportViewModel.open].
 */
@Composable
fun ReportFlow(viewModel: ReportViewModel, snackbar: SnackbarHostState) {
    val sheet by viewModel.sheet.collectAsStateWithLifecycle()
    val message by viewModel.message.collectAsStateWithLifecycle()
    UserMessageEffect(message, snackbar, viewModel::onMessageShown)
    sheet?.let { form ->
        ReportSheet(
            form = form,
            onReason = viewModel::onReason,
            onDetails = viewModel::onDetails,
            onBlock = viewModel::onBlock,
            onSend = viewModel::send,
            onDismiss = viewModel::dismiss,
        )
    }
}

/** Why (one reason), anything else to add, whether to block them too, then Send. */
@Composable
fun ReportSheet(
    form: ReportUiState,
    onReason: (ReportReason) -> Unit,
    onDetails: (String) -> Unit,
    onBlock: (Boolean) -> Unit,
    onSend: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = AvailablissTheme.colors
    val type = AvailablissTheme.type
    val name = form.target.name
    AvBottomSheet(title = form.target.title, onDismissRequest = onDismiss) {
        Text(
            "Tell us what's wrong. We won't tell $name who reported it.",
            style = type.body,
            color = colors.muted,
        )
        GlassPanel(
            Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = "Reason" },
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 2.dp),
            verticalArrangement = Arrangement.Top,
        ) {
            ReportReason.entries.forEachIndexed { i, reason ->
                if (i > 0) RowDivider()
                val selected = form.reason == reason
                Row(
                    Modifier
                        .fillMaxWidth()
                        .height(50.dp)
                        .selectable(selected = selected, enabled = !form.sending, role = Role.RadioButton) { onReason(reason) },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        reason.label,
                        style = if (selected) type.bodySmallStrong else type.body,
                        color = colors.ink,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        Modifier
                            .size(22.dp)
                            .clip(CircleShape)
                            .then(if (selected) Modifier.background(colors.accent) else Modifier.border(1.5.dp, colors.line2, CircleShape)),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (selected) Icon(AvIcons.Check, null, tint = colors.onAccent, modifier = Modifier.size(12.dp))
                    }
                }
            }
        }
        AvTextField(
            value = form.details,
            onValueChange = onDetails,
            label = "Anything else we should know?",
            placeholder = "Optional",
            singleLine = false,
            height = 96.dp,
            capitalization = KeyboardCapitalization.Sentences,
            imeAction = ImeAction.Default,
            enabled = !form.sending,
        )
        if (!form.alreadyBlocked) {
            ToggleRow(
                title = "Also block $name",
                subtitle = "You won't see their messages or get notifications from them.",
                checked = form.block,
                onCheckedChange = { if (!form.sending) onBlock(it) },
                accessibilityLabel = "Also block $name",
            )
        }
        form.error?.let { ErrorBanner(it) }
        PrimaryButton(
            text = "Send report",
            onClick = onSend,
            height = 52.dp,
            shape = Shapes.control,
            enabled = form.canSend,
            loading = form.sending,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Preview
@Composable
private fun ReportSheetPreview() {
    AvailablissPreviewTheme {
        ReportSheet(
            form = ReportUiState(ReportTarget(messageId = "m1", userId = "p", groupId = "g", name = "Priya"), reason = ReportReason.Spam),
            onReason = {},
            onDetails = {},
            onBlock = {},
            onSend = {},
            onDismiss = {},
        )
    }
}
