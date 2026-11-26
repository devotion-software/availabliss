import Foundation
import Testing

@testable import Availabliss

/// Reporting and blocking (docs/API.md): which messages collapse for someone you blocked, which
/// can be reported, and what's sent.
struct BlockingTests {
    private func message(_ id: String, author: String?, kind: Message.Kind = .text, deleted: Bool? = nil) -> Message {
        ChatModelTests.message(id, author: author, kind: kind, deleted: deleted)
    }

    private let blocked: Set<String> = ["mo"]

    @Test func messagesFromSomeoneYouBlockedAreHidden() {
        #expect(message("1", author: "mo").isHidden(blocked: blocked, me: "me"))
        #expect(message("2", author: "mo", kind: .poll).isHidden(blocked: blocked, me: "me"))
        // Even once deleted, nothing of theirs shows.
        #expect(message("3", author: "mo", deleted: true).isHidden(blocked: blocked, me: "me"))
    }

    @Test func everythingElseStays() {
        #expect(!message("1", author: "ana").isHidden(blocked: blocked, me: "me"))
        #expect(!message("2", author: "me").isHidden(blocked: ["me"], me: "me"))
        // Group updates, proposals and events: the group still plans together.
        #expect(!message("3", author: nil, kind: .system).isHidden(blocked: blocked, me: "me"))
        #expect(!message("4", author: "mo", kind: .proposal).isHidden(blocked: blocked, me: "me"))
        #expect(!message("5", author: "mo", kind: .event).isHidden(blocked: blocked, me: "me"))
        #expect(!message("6", author: "mo").isHidden(blocked: [], me: "me"))
    }

    @Test func onlyOthersTextsAndPollsCanBeReported() {
        #expect(message("1", author: "ana").canReport(me: "me"))
        #expect(message("2", author: "ana", kind: .poll).canReport(me: "me"))
        #expect(!message("3", author: "me").canReport(me: "me"))
        #expect(!message("4", author: nil, kind: .system).canReport(me: "me"))
        #expect(!message("5", author: "ana", deleted: true).canReport(me: "me"))
        #expect(!message("6", author: "ana", kind: .proposal).canReport(me: "me"))
    }

    @Test func aQuoteOfABlockedMessageSaysSo() {
        let quote = Message.ReplyPreview(id: "1", authorId: "mo", authorName: "Mo", kind: .text, text: "Rude", deleted: false)
        #expect(quote.snippet(blocked: blocked, me: "me") == "Blocked message")
        #expect(quote.snippet(blocked: [], me: "me") == "Rude")
        let deleted = Message.ReplyPreview(id: "2", authorId: "mo", authorName: "Mo", kind: .text, text: nil, deleted: true)
        #expect(deleted.snippet(blocked: blocked, me: "me") == "Deleted message")
    }

    @Test func theChatsListHidesTheirLatestMessage() {
        let last = ChatSummary.LastMessage(
            id: "1", authorId: "mo", authorName: "Mo Khan", kind: .text, text: "Rude", deleted: false, createdAt: Fixtures.date("2026-11-16T12:00:00Z"))
        #expect(last.preview(me: "me", blocked: blocked) == "Mo: Blocked message")
        #expect(last.preview(me: "me") == "Mo: Rude")
    }

    @Test func reportingAMessageSendsItsId() throws {
        let target = try #require(ReportTarget.message(message("m1", author: "mo"), author: Fixtures.member("mo", "Mo Khan")))
        #expect(target.name == "Mo Khan")
        #expect(target.firstName == "Mo")
        let body = target.body(reason: .harassment, details: "  ", block: false)
        #expect(body == ReportBody(messageId: "m1", reason: .harassment))
        let json = try Fixtures.object(body)
        #expect(json["messageId"] as? String == "m1")
        #expect(json["reason"] as? String == "harassment")
        #expect(json["details"] == nil)
        #expect(json["block"] == nil)
        #expect(json["userId"] == nil)
    }

    @Test func reportingAPersonSendsThemAndTheGroup() {
        let target = ReportTarget.person(Fixtures.member("mo", "Mo Khan"), groupId: "g1")
        let body = target.body(reason: .other, details: " They keep messaging me ", block: true)
        #expect(body == ReportBody(userId: "mo", groupId: "g1", reason: .other, details: "They keep messaging me", block: true))
    }

    @Test func detailsAreCappedAt1000Characters() {
        let target = ReportTarget.person(Fixtures.member("mo", "Mo Khan"), groupId: "g1")
        #expect(target.body(reason: .spam, details: String(repeating: "a", count: 1200), block: false).details?.count == 1000)
    }

    @Test func blockedPeopleDecode() throws {
        let response = try Fixtures.decode(
            BlockedUsersResponse.self,
            #"{"blocked":[{"id":"mo","name":"Mo Khan","username":null,"image":null,"blockedAt":"2026-11-20T09:30:00.000Z"}]}"#)
        #expect(response.blocked.map(\.id) == ["mo"])
        #expect(response.blocked[0].username == nil)
        let changed = try Fixtures.decode(BlocksChangedPayload.self, #"{"blockedUserIds":["mo","sam"]}"#)
        #expect(changed.blockedUserIds == ["mo", "sam"])
    }

    @Test func reasonsReadAsSentences() {
        #expect(ReportReason.allCases.map(\.label) == ["Spam", "Harassment or bullying", "Inappropriate content", "Pretending to be someone else", "Something else"])
    }
}
