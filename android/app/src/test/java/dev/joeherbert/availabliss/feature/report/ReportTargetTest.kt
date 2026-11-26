package dev.joeherbert.availabliss.feature.report

import dev.joeherbert.availabliss.core.network.model.ReportBody
import dev.joeherbert.availabliss.core.network.model.ReportReason
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The report sheet: its title, the request it sends and the thank-you line. */
class ReportTargetTest {
    private val message = ReportTarget(messageId = "m1", userId = "u1", groupId = "g1", name = "Priya")
    private val person = ReportTarget(userId = "u1", groupId = "g1", name = "Priya")

    @Test fun titles() {
        assertEquals("Report message", message.title)
        assertEquals("Report Priya", person.title)
    }

    @Test fun `a message report sends the message alone`() {
        assertEquals(ReportBody(ReportReason.Spam, messageId = "m1"), message.body(ReportReason.Spam, details = "  ", block = false))
    }

    @Test fun `a person report sends who and where, trimmed details and block`() {
        assertEquals(
            ReportBody(ReportReason.Other, userId = "u1", groupId = "g1", details = "Keeps messaging me", block = true),
            person.body(ReportReason.Other, details = "  Keeps messaging me \n", block = true),
        )
    }

    @Test fun `details are capped at the server's limit`() {
        assertEquals(ReportBody.MAX_DETAILS, person.body(ReportReason.Other, "a".repeat(1200), block = false).details!!.length)
    }

    @Test fun `send needs a reason`() {
        assertFalse(ReportUiState(person).canSend)
        assertTrue(ReportUiState(person, reason = ReportReason.Harassment).canSend)
        assertFalse(ReportUiState(person, reason = ReportReason.Harassment, sending = true).canSend)
        assertNull(ReportUiState(person).reason)
    }

    @Test fun `thank-you line says when they're now blocked`() {
        assertEquals("Thanks for reporting. We'll look at it within 24 hours.", reportSentMessage("Priya", blocked = false))
        assertEquals("Thanks for reporting. We'll look at it within 24 hours. Priya is blocked.", reportSentMessage("Priya", blocked = true))
    }

    @Test fun `reasons read as the sheet shows them`() {
        assertEquals(
            listOf("Spam", "Harassment or bullying", "Inappropriate content", "Pretending to be someone else", "Something else"),
            ReportReason.entries.map { it.label },
        )
    }
}
