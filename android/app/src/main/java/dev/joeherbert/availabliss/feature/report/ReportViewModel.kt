package dev.joeherbert.availabliss.feature.report

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.joeherbert.availabliss.core.common.UserMessage
import dev.joeherbert.availabliss.core.data.ModerationRepository
import dev.joeherbert.availabliss.core.network.ApiResult
import dev.joeherbert.availabliss.core.network.model.ReportBody
import dev.joeherbert.availabliss.core.network.model.ReportReason
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * What's being reported: a message ([isMessage], by [userId]) or a person ([userId] in [groupId]).
 * [name] is who, for "Report Priya" and "Also block Priya".
 */
data class ReportTarget(
    val messageId: String? = null,
    val userId: String,
    val groupId: String? = null,
    val name: String,
    val isMessage: Boolean = messageId != null,
) {
    /** "Report message" or "Report Priya". */
    val title: String get() = if (isMessage) "Report message" else "Report $name"

    /** The request: the message alone (the server knows who sent it), or the person and group. */
    fun body(reason: ReportReason, details: String, block: Boolean): ReportBody = ReportBody(
        reason = reason,
        messageId = messageId.takeIf { isMessage },
        userId = userId.takeIf { !isMessage },
        groupId = groupId.takeIf { !isMessage },
        details = details.trim().takeIf { it.isNotEmpty() }?.take(ReportBody.MAX_DETAILS),
        block = true.takeIf { block },
    )
}

/** The report sheet's form. [alreadyBlocked] hides "Also block". */
data class ReportUiState(
    val target: ReportTarget,
    val reason: ReportReason? = null,
    val details: String = "",
    val block: Boolean = false,
    val alreadyBlocked: Boolean = false,
    val sending: Boolean = false,
    val error: String? = null,
) {
    val canSend: Boolean get() = reason != null && !sending
}

/** "Thanks for reporting. We'll look at it within 24 hours." and, when they're now blocked, "Priya is blocked." */
fun reportSentMessage(name: String, blocked: Boolean): String =
    "Thanks for reporting. We'll look at it within 24 hours." + if (blocked) " $name is blocked." else ""

/** Report a message or a person (API.md "Reporting and blocking"): the sheet, from the chat or a member's actions. */
@HiltViewModel
class ReportViewModel @Inject constructor(private val moderation: ModerationRepository) : ViewModel() {
    private val _sheet = MutableStateFlow<ReportUiState?>(null)

    /** Non-null while the report sheet is open. */
    val sheet: StateFlow<ReportUiState?> = _sheet.asStateFlow()

    private val _message = MutableStateFlow<UserMessage?>(null)

    /** "Thanks for reporting…", once sent. */
    val message: StateFlow<UserMessage?> = _message.asStateFlow()

    fun open(target: ReportTarget) {
        _sheet.value = ReportUiState(target, alreadyBlocked = target.userId in moderation.blockedIds.value)
    }

    fun dismiss() {
        if (_sheet.value?.sending == true) return
        _sheet.value = null
    }

    fun onReason(reason: ReportReason) = _sheet.update { it?.copy(reason = reason, error = null) }

    fun onDetails(text: String) = _sheet.update { it?.copy(details = text.take(ReportBody.MAX_DETAILS)) }

    fun onBlock(block: Boolean) = _sheet.update { it?.copy(block = block) }

    fun send() {
        val form = _sheet.value ?: return
        val reason = form.reason ?: return
        if (form.sending) return
        val block = form.block && !form.alreadyBlocked
        _sheet.value = form.copy(sending = true, error = null)
        viewModelScope.launch {
            when (val result = moderation.report(form.target.body(reason, form.details, block), authorId = form.target.userId)) {
                is ApiResult.Success -> {
                    _sheet.value = null
                    _message.value = UserMessage(reportSentMessage(form.target.name, blocked = block && result.value.blocked))
                }
                is ApiResult.Failure -> _sheet.update { it?.copy(sending = false, error = result.error.message) }
            }
        }
    }

    fun onMessageShown(message: UserMessage) = _message.update { if (it?.id == message.id) null else it }
}
