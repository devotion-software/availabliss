package dev.joeherbert.availabliss.feature.chat

import dev.joeherbert.availabliss.core.network.model.Member
import dev.joeherbert.availabliss.core.network.model.Message
import dev.joeherbert.availabliss.core.network.model.MessageKind
import dev.joeherbert.availabliss.core.network.model.MessageReaction
import dev.joeherbert.availabliss.core.network.model.MessageReply
import dev.joeherbert.availabliss.core.network.model.Poll
import dev.joeherbert.availabliss.core.network.model.PollOption
import dev.joeherbert.availabliss.core.network.model.Role
import dev.joeherbert.availabliss.feature.common.MemberDirectory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

/** Blocked people's messages collapse, and other people's messages can be reported (API.md "Reporting and blocking"). */
class ChatBlockedTest {
    private val directory = MemberDirectory(
        listOf(
            Member("me", "Sam Taylor", role = Role.Owner, synced = true, joinedAt = "2026-01-01T00:00:00.000Z"),
            Member("p", "Priya Shah", role = Role.Member, synced = true, joinedAt = "2026-01-01T00:00:00.000Z"),
            Member("x", "Alex Morgan", role = Role.Member, synced = true, joinedAt = "2026-01-01T00:00:00.000Z"),
        ),
        meId = "me",
    )

    private fun msg(
        id: String,
        author: String?,
        kind: MessageKind = MessageKind.Text,
        deleted: Boolean = false,
        replyTo: MessageReply? = null,
        poll: Poll? = null,
    ) = Message(
        id = id,
        groupId = "g",
        authorId = author,
        kind = kind,
        body = if (deleted) null else "Hello from $author",
        poll = poll,
        deleted = deleted,
        replyTo = replyTo,
        createdAt = "2026-11-16T12:00:00.000Z",
        reactions = if (deleted) emptyList() else listOf(MessageReaction("👍", listOf("me"))),
    )

    private fun items(messages: List<Message>, blocked: Set<String> = setOf("x")) =
        buildChatItems(messages, directory, 3, emptyMap(), emptyMap(), today = LocalDate.of(2026, 11, 16), blocked = blocked)

    @Test fun `a blocked person's message is a muted row with nothing of theirs`() {
        val row = items(listOf(msg("m1", "x"))).filterIsInstance<ChatItem.Text>().single()
        assertTrue(row.blocked)
        assertTrue(row.deleted)
        assertEquals("Message from someone you blocked", row.text)
        assertEquals("Message from someone you blocked", row.accessibilityLabel)
        assertNull(row.author)
        assertNull(row.authorName)
        assertNull(row.quote)
        assertTrue(row.reactions.isEmpty())
        assertTrue(row.attachments.isEmpty())
        assertFalse(row.canReact)
        assertFalse(row.canReply)
        assertFalse(row.canReport)
        assertFalse(row.canEdit)
    }

    @Test fun `a blocked person's poll collapses too`() {
        val poll = Poll("poll1", "Which pub?", options = listOf(PollOption("a", "The Crown"), PollOption("b", "The Swan")))
        val list = items(listOf(msg("m1", "x", kind = MessageKind.Poll, poll = poll)))
        assertTrue(list.none { it is ChatItem.PollItem })
        assertTrue(list.filterIsInstance<ChatItem.Text>().single().blocked)
    }

    @Test fun `others are unchanged, and unblocking shows the message again`() {
        val messages = listOf(msg("m1", "p"), msg("m2", "x"))
        val shown = items(messages, blocked = emptySet()).filterIsInstance<ChatItem.Text>()
        assertTrue(shown.none { it.blocked })
        assertEquals("Hello from x", shown.first { it.id == "m2" }.text)
        val priya = items(messages).filterIsInstance<ChatItem.Text>().first { it.id == "m1" }
        assertFalse(priya.blocked)
        assertEquals("Hello from p", priya.text)
    }

    @Test fun `group updates from a blocked person's actions aren't hidden`() {
        val system = Message(id = "s1", groupId = "g", authorId = null, kind = MessageKind.System, body = "Alex joined", createdAt = "2026-11-16T12:00:00.000Z")
        assertEquals("Alex joined", items(listOf(system)).filterIsInstance<ChatItem.System>().single().text)
    }

    @Test fun `only other people's live text messages and polls can be reported`() {
        assertTrue(msg("m", "p").canReport(directory))
        assertTrue(msg("m", "p", kind = MessageKind.Poll).canReport(directory))
        assertFalse(msg("m", "me").canReport(directory))
        assertFalse(msg("m", "p", deleted = true).canReport(directory))
        assertFalse(msg("m", null, kind = MessageKind.System).canReport(directory))
        assertFalse(msg("m", "p", kind = MessageKind.Proposal).canReport(directory))

        val rows = items(listOf(msg("m1", "p"), msg("m2", "me")), blocked = emptySet()).filterIsInstance<ChatItem.Text>()
        assertTrue(rows.first { it.id == "m1" }.canReport)
        assertFalse(rows.first { it.id == "m2" }.canReport)
    }

    @Test fun `a quote of a blocked person's message says Blocked message`() {
        val reply = msg("m2", "p", replyTo = MessageReply(id = "m1", authorId = "x", text = "Something rude"))
        val quote = items(listOf(reply)).filterIsInstance<ChatItem.Text>().single().quote!!
        assertEquals("Blocked message", quote.snippet)
        assertTrue(quote.deleted)
        assertEquals("Something rude", items(listOf(reply), blocked = emptySet()).filterIsInstance<ChatItem.Text>().single().quote!!.snippet)
    }
}
