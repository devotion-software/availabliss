package dev.joeherbert.availabliss.core.data

import dev.joeherbert.availabliss.core.live.LivePayload
import dev.joeherbert.availabliss.core.live.decode
import dev.joeherbert.availabliss.core.network.ApiError
import dev.joeherbert.availabliss.core.network.ApiResult
import dev.joeherbert.availabliss.core.network.NetworkModule
import dev.joeherbert.availabliss.core.network.model.BlockedUsersResponse
import dev.joeherbert.availabliss.core.network.model.LiveEvent
import dev.joeherbert.availabliss.core.network.model.ReportBody
import dev.joeherbert.availabliss.core.network.model.ReportReason
import dev.joeherbert.availabliss.core.network.model.ReportResult
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Reporting and blocking: the wire models, the live event and an older server's 404. */
class ModerationTest {
    private val json = NetworkModule.provideJson()

    @Test fun `decodes the blocked list, with or without a username and photo`() {
        val body = """{"blocked":[
            {"id":"u1","name":"Alex Morgan","username":"alexm","image":"https://cdn.example/a.jpg","blockedAt":"2026-11-20T10:00:00.000Z"},
            {"id":"u2","name":"Jo","username":null,"image":null,"blockedAt":"2026-11-19T10:00:00.000Z"},
            {"id":"u3","name":"Kim","blockedAt":"2026-11-18T10:00:00.000Z"}]}"""
        val blocked = json.decodeFromString(BlockedUsersResponse.serializer(), body).blocked
        assertEquals(listOf("u1", "u2", "u3"), blocked.map { it.id })
        assertEquals("alexm", blocked[0].username)
        assertNull(blocked[1].username)
        assertNull(blocked[2].image)
        assertTrue(json.decodeFromString(BlockedUsersResponse.serializer(), """{"blocked":[]}""").blocked.isEmpty())
    }

    @Test fun `decodes a report result`() {
        assertEquals(ReportResult("r1", blocked = true), json.decodeFromString(ReportResult.serializer(), """{"id":"r1","blocked":true}"""))
    }

    @Test fun `a report sends only what's set, with the reason's wire value`() {
        val message = json.encodeToString(ReportBody.serializer(), ReportBody(ReportReason.Harassment, messageId = "m1"))
        assertEquals("""{"reason":"harassment","messageId":"m1"}""", message)
        val person = json.encodeToString(
            ReportBody.serializer(),
            ReportBody(ReportReason.Impersonation, userId = "u1", groupId = "g1", details = "Not really them", block = true),
        )
        assertEquals("""{"reason":"impersonation","userId":"u1","groupId":"g1","details":"Not really them","block":true}""", person)
        assertEquals(
            listOf("spam", "harassment", "inappropriate", "impersonation", "other"),
            ReportReason.entries.map { json.encodeToString(ReportReason.serializer(), it).trim('"') },
        )
    }

    @Test fun `an older server's 404 means nobody is blocked`() {
        assertEquals(ApiResult.Success(emptyList<Any>()), blockedListFrom(ApiResult.Failure(ApiError.NotFound())))
        assertEquals(ApiResult.Success(emptyList<Any>()), blockedListFrom(ApiResult.Failure(ApiError.Unknown(httpCode = 404))))
        val offline = ApiResult.Failure(ApiError.Network())
        assertEquals(offline, blockedListFrom(offline))
    }

    @Test fun `decodes blocks changed`() {
        val payload = json.parseToJsonElement("""{"blockedUserIds":["u1","u2"]}""") as JsonObject
        val decoded = LiveEvent(type = LiveEvent.BLOCKS_CHANGED, payload = payload).decode(json)
        assertEquals(LivePayload.BlocksChanged(listOf("u1", "u2")), decoded)
    }
}
