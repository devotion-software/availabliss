package dev.joeherbert.availabliss.core.network.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Why something was reported (`POST /reports`). Sent, never decoded. */
@Serializable
enum class ReportReason(val label: String) {
    @SerialName("spam") Spam("Spam"),
    @SerialName("harassment") Harassment("Harassment or bullying"),
    @SerialName("inappropriate") Inappropriate("Inappropriate content"),
    @SerialName("impersonation") Impersonation("Pretending to be someone else"),
    @SerialName("other") Other("Something else"),
}

/**
 * `POST /reports`: a message ([messageId], which reports its author) or a person ([userId], with
 * the [groupId] it happened in). [block] blocks them in the same step.
 */
@Serializable
data class ReportBody(
    val reason: ReportReason,
    val messageId: String? = null,
    val userId: String? = null,
    val groupId: String? = null,
    val details: String? = null,
    val block: Boolean? = null,
) {
    companion object {
        /** The server's limit on [details]. */
        const val MAX_DETAILS = 1000
    }
}

/** What `POST /reports` returns: [blocked] when the person is now blocked (asked for, or already). */
@Serializable
data class ReportResult(val id: String, val blocked: Boolean = false)

/** Someone you blocked (`GET /me/blocked`). */
@Serializable
data class BlockedUser(
    val id: String,
    val name: String,
    val username: String? = null,
    val image: String? = null,
    val blockedAt: String = "",
)

/** `GET /me/blocked`: most recent first. */
@Serializable
data class BlockedUsersResponse(val blocked: List<BlockedUser> = emptyList())
