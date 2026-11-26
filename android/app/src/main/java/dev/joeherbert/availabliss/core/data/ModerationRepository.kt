package dev.joeherbert.availabliss.core.data

import dev.joeherbert.availabliss.core.common.ApplicationScope
import dev.joeherbert.availabliss.core.live.LiveEvents
import dev.joeherbert.availabliss.core.live.LivePayload
import dev.joeherbert.availabliss.core.network.ApiError
import dev.joeherbert.availabliss.core.network.ApiResult
import dev.joeherbert.availabliss.core.network.AvailablissApi
import dev.joeherbert.availabliss.core.network.model.BlockedUser
import dev.joeherbert.availabliss.core.network.model.BlockedUsersResponse
import dev.joeherbert.availabliss.core.network.model.ReportBody
import dev.joeherbert.availabliss.core.network.model.ReportResult
import dev.joeherbert.availabliss.core.network.onSuccess
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Reporting and blocking (API.md "Reporting and blocking"). [blockedIds] is who the signed-in user
 * has blocked: their messages collapse in the chat and the member list marks them. It's loaded
 * when the session starts ([refresh], from SessionManager), and kept current by `blocks.changed`
 * (any device), by reconnecting, and by [block] / [unblock] / [report] here.
 */
@Singleton
class ModerationRepository @Inject constructor(
    private val api: AvailablissApi,
    private val call: ApiCaller,
    liveEvents: LiveEvents,
    @ApplicationScope scope: CoroutineScope,
) {
    private val _blockedIds = MutableStateFlow<Set<String>>(emptySet())
    val blockedIds: StateFlow<Set<String>> = _blockedIds.asStateFlow()

    /** The people behind [blockedIds] (for Settings → Blocked people); null until loaded. */
    private val _blocked = MutableStateFlow<List<BlockedUser>?>(null)
    val blocked: StateFlow<List<BlockedUser>?> = _blocked.asStateFlow()

    init {
        scope.launch {
            liveEvents.payloads.filterIsInstance<LivePayload.BlocksChanged>().collect { event ->
                val ids = event.blockedUserIds.toSet()
                _blockedIds.value = ids
                // Someone new (blocked on another device) needs their name and photo for the list.
                if (_blocked.value?.map { it.id }?.toSet() != ids) refresh()
            }
        }
        scope.launch { liveEvents.reconnected.collect { refresh() } }
    }

    suspend fun refresh(): ApiResult<List<BlockedUser>> =
        blockedListFrom(call { api.getBlocked() }).onSuccess { list ->
            _blocked.value = list
            _blockedIds.value = list.mapTo(LinkedHashSet()) { it.id }
        }

    suspend fun block(userId: String): ApiResult<Unit> =
        call { api.block(userId) }.onSuccess {
            _blockedIds.update { it + userId }
            refresh()
        }

    suspend fun unblock(userId: String): ApiResult<Unit> =
        call { api.unblock(userId) }.onSuccess {
            _blockedIds.update { it - userId }
            _blocked.update { list -> list?.filterNot { it.id == userId } }
        }

    /** Sends a report; when [ReportResult.blocked], the person is now blocked here too. */
    suspend fun report(body: ReportBody, authorId: String?): ApiResult<ReportResult> =
        call { api.report(body) }.onSuccess { result ->
            val who = body.userId ?: authorId
            if (result.blocked && who != null && who !in _blockedIds.value) {
                _blockedIds.update { it + who }
                refresh()
            }
        }

    fun clear() {
        _blockedIds.value = emptySet()
        _blocked.value = null
    }
}

/** `GET /me/blocked`'s list; a 404 (an older server without blocking) means nobody is blocked. */
internal fun blockedListFrom(result: ApiResult<BlockedUsersResponse>): ApiResult<List<BlockedUser>> = when (result) {
    is ApiResult.Success -> ApiResult.Success(result.value.blocked)
    is ApiResult.Failure -> {
        val error = result.error
        if (error is ApiError.NotFound || (error is ApiError.Unknown && error.httpCode == 404)) ApiResult.Success(emptyList())
        else result
    }
}
