package dev.joeherbert.availabliss.feature.members

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.joeherbert.availabliss.core.common.DateTimes
import dev.joeherbert.availabliss.core.common.UserMessage
import dev.joeherbert.availabliss.core.data.GroupsRepository
import dev.joeherbert.availabliss.core.data.ModerationRepository
import dev.joeherbert.availabliss.core.data.UserRepository
import dev.joeherbert.availabliss.core.live.LiveEvents
import dev.joeherbert.availabliss.core.live.LivePayload
import dev.joeherbert.availabliss.core.network.ApiResult
import dev.joeherbert.availabliss.core.network.getOrNull
import dev.joeherbert.availabliss.core.network.model.Group
import dev.joeherbert.availabliss.core.network.model.GroupInvite
import dev.joeherbert.availabliss.core.network.model.Role
import dev.joeherbert.availabliss.feature.common.InviteRecipient
import dev.joeherbert.availabliss.feature.common.InviteRecipients
import dev.joeherbert.availabliss.feature.common.InviteRecipientsState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class MemberUi(
    val userId: String,
    val name: String,
    val image: String?,
    val role: Role,
    val synced: Boolean,
    val isMe: Boolean,
    /** Actions the current user may take on this member. */
    val canPromote: Boolean,
    val canDemote: Boolean,
    val canRemove: Boolean,
    /** The name they chose for this group ([name] then shows it), or null for their account name. */
    val nameInGroup: String? = null,
    /** Change the name they go by in this group: your own, or as an admin anyone's. */
    val canRename: Boolean = false,
    /** You blocked them: their messages are hidden from you ("Blocked" on their row). */
    val blocked: Boolean = false,
) {
    /** Report and Block / Unblock: anyone but you. */
    val canModerate: Boolean get() = !isMe

    val hasActions: Boolean get() = canRename || canPromote || canDemote || canRemove || canModerate
}

/** "Change name in group" for one member: [draft] starts as the name they go by now. */
data class NameEditorUi(
    val member: MemberUi,
    val draft: String,
    /** Your own account name (when it's you), so typing it goes back to it; unknown for others. */
    val accountName: String? = null,
    val saving: Boolean = false,
) {
    /** What Save sends: the trimmed name, or null (their account name) when blank or your account name. */
    val toSave: String? get() = draft.trim().takeIf { it.isNotEmpty() && it != accountName }

    val canSave: Boolean get() = !saving && draft.trim() != member.name && toSave != member.nameInGroup

    companion object {
        /** The server's limit on a name in a group. */
        const val MAX_LENGTH = 80
    }
}

/** Destructive actions waiting for confirmation. */
sealed interface ConfirmAction {
    data class Remove(val member: MemberUi) : ConfirmAction
    data class Block(val member: MemberUi) : ConfirmAction
}

/** "sam@example.com" / "@sam" + "Invited · invite expires Saturday 28 November", or the link. */
data class InviteUi(
    val id: String,
    val title: String,
    val status: String,
    val isLink: Boolean,
    val url: String,
    /** For a link: "3 of 5 people can still join with this link." */
    val summary: String = "",
    /** Sent to someone's username (to their Activity), not emailed. */
    val byUsername: Boolean = false,
)

data class MembersUiState(
    val groupName: String = "",
    val members: List<MemberUi> = emptyList(),
    val myRole: Role? = null,
    val loading: Boolean = true,
    val error: String? = null,
    /** Who to invite, by email or username. */
    val recipients: InviteRecipientsState = InviteRecipientsState(),
    /** Live invites, newest first (admins only). */
    val invites: List<InviteUi> = emptyList(),
    val creatingLink: Boolean = false,
    val sendingInvites: Boolean = false,
    /** Invite URL to hand to the share sheet; cleared via [MembersViewModel.onShareHandled]. */
    val pendingShareUrl: String? = null,
    val confirm: ConfirmAction? = null,
    val working: Boolean = false,
    /** The "Change name in group" sheet, when open. */
    val nameEditor: NameEditorUi? = null,
    /** True once the user is no longer in the group (removed, or left from Group settings): navigate away. */
    val left: Boolean = false,
    val message: UserMessage? = null,
) {
    val isAdmin: Boolean get() = myRole?.isAdmin == true

    /** The newest link anyone can use. */
    val link: InviteUi? get() = invites.firstOrNull { it.isLink }
}

@HiltViewModel
class MembersViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val groups: GroupsRepository,
    private val users: UserRepository,
    private val moderation: ModerationRepository,
    liveEvents: LiveEvents,
) : ViewModel() {

    val groupId: String = savedStateHandle.get<String>("groupId").orEmpty()

    private val _state = MutableStateFlow(MembersUiState())
    val state: StateFlow<MembersUiState> = _state.asStateFlow()

    private val recipients = InviteRecipients(viewModelScope, users::checkUsername, selfId = { users.user.value?.id })

    init {
        viewModelScope.launch { recipients.state.collect { r -> _state.update { it.copy(recipients = r) } } }
        viewModelScope.launch {
            combine(groups.group(groupId), users.user, moderation.blockedIds) { group, user, blocked -> Triple(group, user?.id, blocked) }
                .collect { (group, meId, blocked) ->
                    if (group != null) _state.update { it.withGroup(group, meId, blocked) }
                }
        }
        refresh()
        viewModelScope.launch {
            liveEvents.payloadsFor(groupId).collect { payload ->
                when (payload) {
                    is LivePayload.MemberRemoved ->
                        if (payload.userId == users.user.value?.id) _state.update { it.copy(left = true) } else refresh()
                    is LivePayload.MemberChanged, is LivePayload.GroupUpdated -> refresh()
                    else -> Unit
                }
            }
        }
        viewModelScope.launch { liveEvents.reconnected.collect { refresh() } }
    }

    fun refresh() {
        viewModelScope.launch {
            when (val result = groups.refreshGroup(groupId)) {
                is ApiResult.Success -> {
                    _state.update { it.copy(loading = false, error = null) }
                    if (_state.value.isAdmin) loadInvites()
                }
                is ApiResult.Failure -> _state.update { it.copy(loading = false, error = result.error.message) }
            }
        }
    }

    // region Invites
    private suspend fun loadInvites() {
        groups.invites(groupId).getOrNull()?.let { list -> _state.update { it.copy(invites = list.map(::inviteUi)) } }
    }

    /** Shares the newest link anyone can use, making one (for one person) first if there isn't one. */
    fun shareInviteLink() {
        _state.value.link?.let { link ->
            _state.update { it.copy(pendingShareUrl = link.url) }
            return
        }
        createInviteLink(1)
    }

    /** Makes a link [maxUses] people can join with (null: no limit), then shares it. */
    fun createInviteLink(maxUses: Int?) {
        if (_state.value.creatingLink) return
        _state.update { it.copy(creatingLink = true) }
        viewModelScope.launch {
            when (val result = groups.createInvite(groupId, maxUses = maxUses)) {
                is ApiResult.Success -> _state.update {
                    it.copy(creatingLink = false, pendingShareUrl = result.value.url, invites = result.value.invites.map(::inviteUi) + it.invites)
                }
                is ApiResult.Failure -> _state.update { it.copy(creatingLink = false, message = UserMessage(result.error.message)) }
            }
        }
    }

    fun onShareHandled() = _state.update { it.copy(pendingShareUrl = null) }

    fun onInviteDraftChange(text: String) = recipients.onDraftChange(text)

    fun addInviteRecipient() = recipients.add()

    fun removeInviteRecipient(recipient: InviteRecipient) = recipients.remove(recipient)

    /**
     * Invites everyone added (and anything still typed): each email gets its own emailed
     * invite, each username an invite in their Activity. Only that person can join.
     */
    fun sendInvites() {
        if (_state.value.sendingInvites) return
        _state.update { it.copy(sendingInvites = true) }
        viewModelScope.launch {
            val r = if (recipients.addDraft()) recipients.state.value else null
            if (r == null || r.recipients.isEmpty()) return@launch _state.update { it.copy(sendingInvites = false) }
            val labels = r.labels
            when (val result = groups.createInvite(groupId, r.emails, r.usernames)) {
                is ApiResult.Success -> {
                    recipients.clear()
                    _state.update { s ->
                        s.copy(
                            sendingInvites = false,
                            invites = result.value.invites.map(::inviteUi) + s.invites.filterNot { it.title in labels },
                            message = UserMessage(if (labels.size == 1) "Invite sent to ${labels.first()}" else "Invites sent to ${labels.size} people"),
                        )
                    }
                }
                is ApiResult.Failure -> _state.update { it.copy(sendingInvites = false, message = UserMessage(result.error.message)) }
            }
        }
    }

    fun revokeInvite(invite: InviteUi) {
        viewModelScope.launch {
            when (val result = groups.revokeInvite(groupId, invite.id)) {
                is ApiResult.Success -> _state.update { s ->
                    s.copy(
                        invites = s.invites.filterNot { it.id == invite.id },
                        message = UserMessage(if (invite.isLink) "Link revoked: it no longer works" else "Invite for ${invite.title} revoked"),
                    )
                }
                is ApiResult.Failure -> showMessage(result.error.message)
            }
        }
    }

    private fun inviteUi(invite: GroupInvite): InviteUi {
        val expires = DateTimes.localDateTime(invite.expiresAt)?.let { DateTimes.longDay(it.toLocalDate()) }.orEmpty()
        return InviteUi(
            id = invite.id,
            title = invite.email ?: invite.username?.let { "@$it" } ?: invite.name ?: invite.url,
            status = if (invite.isLink) "${invite.linkUsage} · expires $expires" else "Invited · invite expires $expires",
            isLink = invite.isLink,
            url = invite.url,
            summary = invite.linkSummary,
            byUsername = invite.email == null && (invite.username != null || invite.name != null),
        )
    }
    // endregion

    // region Roles & membership
    fun setRole(member: MemberUi, role: Role) {
        viewModelScope.launch {
            val result = groups.setRole(groupId, member.userId, role)
            if (result is ApiResult.Failure) showMessage(result.error.message)
            else showMessage(if (role == Role.Admin) "${member.name} is now an admin" else "${member.name} is now a member")
        }
    }

    fun openNameEditor(member: MemberUi) = _state.update {
        it.copy(nameEditor = NameEditorUi(member, draft = member.name, accountName = if (member.isMe) users.user.value?.accountName else null))
    }

    fun onNameDraftChange(text: String) = _state.update { s ->
        s.copy(nameEditor = s.nameEditor?.copy(draft = text.take(NameEditorUi.MAX_LENGTH)))
    }

    fun closeNameEditor() = _state.update { it.copy(nameEditor = null) }

    /** Saves the sheet's name, or with [useAccountName] clears it so they go by their account name. */
    fun saveName(useAccountName: Boolean = false) {
        val editor = _state.value.nameEditor ?: return
        if (editor.saving) return
        val name = if (useAccountName) null else editor.toSave
        if (!useAccountName && !editor.canSave) return
        _state.update { it.copy(nameEditor = editor.copy(saving = true)) }
        viewModelScope.launch {
            when (val result = groups.setMemberName(groupId, editor.member.userId, name)) {
                is ApiResult.Success -> _state.update { s ->
                    val updated = result.value
                    val who = if (editor.member.isMe) "your" else "their"
                    s.copy(
                        nameEditor = null,
                        members = s.members.map { m -> if (m.userId == updated.userId) m.copy(name = updated.name, nameInGroup = updated.nameInGroup) else m },
                        message = UserMessage(if (updated.nameInGroup == null) "Back to $who account name" else "Name updated"),
                    )
                }
                is ApiResult.Failure -> _state.update { s ->
                    s.copy(nameEditor = s.nameEditor?.copy(saving = false), message = UserMessage(result.error.message))
                }
            }
        }
    }

    // region Blocking
    /** Block asks first; see [confirm]. */
    fun requestBlock(member: MemberUi) = _state.update { it.copy(confirm = ConfirmAction.Block(member)) }

    fun unblock(member: MemberUi) {
        viewModelScope.launch {
            when (val result = moderation.unblock(member.userId)) {
                is ApiResult.Success -> showMessage("${member.name} is unblocked")
                is ApiResult.Failure -> showMessage(result.error.message)
            }
        }
    }
    // endregion

    fun requestRemove(member: MemberUi) = _state.update { it.copy(confirm = ConfirmAction.Remove(member)) }

    fun dismissConfirm() = _state.update { it.copy(confirm = null) }

    fun confirm() {
        val action = _state.value.confirm ?: return
        _state.update { it.copy(working = true) }
        viewModelScope.launch {
            val result: ApiResult<Unit> = when (action) {
                is ConfirmAction.Remove -> groups.removeMember(groupId, action.member.userId)
                is ConfirmAction.Block -> moderation.block(action.member.userId)
            }
            when (result) {
                is ApiResult.Success -> _state.update {
                    it.copy(
                        working = false,
                        confirm = null,
                        message = (action as? ConfirmAction.Block)?.let { b -> UserMessage("${b.member.name} is blocked") } ?: it.message,
                    )
                }
                is ApiResult.Failure -> _state.update {
                    it.copy(working = false, confirm = null, message = UserMessage(result.error.message))
                }
            }
            if (action is ConfirmAction.Remove) groups.refreshGroups()
        }
    }
    // endregion

    fun messageShown(message: UserMessage) = _state.update { if (it.message?.id == message.id) it.copy(message = null) else it }

    private fun showMessage(text: String) = _state.update { it.copy(message = UserMessage(text)) }

    private fun MembersUiState.withGroup(group: Group, meId: String?, blocked: Set<String>): MembersUiState {
        val myRole = group.members.firstOrNull { it.userId == meId }?.role ?: group.role
        val members = group.members
            .sortedWith(compareBy({ it.userId != meId }, { it.role.ordinal }, { it.name.lowercase() }))
            .map { m ->
                val isMe = m.userId == meId
                val manageable = !isMe && m.role != Role.Owner && myRole.isAdmin
                MemberUi(
                    userId = m.userId,
                    name = m.name,
                    image = m.image,
                    role = m.role,
                    synced = m.synced,
                    isMe = isMe,
                    canPromote = manageable && m.role == Role.Member,
                    canDemote = manageable && m.role == Role.Admin,
                    canRemove = manageable,
                    nameInGroup = m.nameInGroup,
                    canRename = isMe || myRole.isAdmin,
                    blocked = !isMe && m.userId in blocked,
                )
            }
        return copy(
            groupName = group.name,
            members = members,
            myRole = myRole,
            loading = false,
        )
    }
}
