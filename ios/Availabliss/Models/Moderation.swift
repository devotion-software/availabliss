import Foundation

/// Reporting and blocking (docs/API.md, "Reporting and blocking"): App Store guideline 1.2.

/// Why something is reported (`POST /reports`).
enum ReportReason: String, Codable, Sendable, CaseIterable, Identifiable {
    case spam, harassment, inappropriate, impersonation, other

    var id: String { rawValue }

    /// As the report sheet lists it.
    var label: String {
        switch self {
        case .spam: "Spam"
        case .harassment: "Harassment or bullying"
        case .inappropriate: "Inappropriate content"
        case .impersonation: "Pretending to be someone else"
        case .other: "Something else"
        }
    }
}

/// `POST /reports`: a message (its author is reported), or a person (with the group it happened in).
struct ReportBody: Encodable, Sendable, Equatable {
    var messageId: String?
    var userId: String?
    var groupId: String?
    let reason: ReportReason
    /// Up to 1000 characters.
    var details: String?
    /// Also block the reported person.
    var block: Bool?

    static let maxDetails = 1000
}

/// What `POST /reports` returns.
struct ReportResult: Decodable, Sendable {
    let id: String
    /// The reported person is now blocked (`block: true`, or they already were).
    let blocked: Bool
}

/// Someone you blocked (`GET /me/blocked`).
struct BlockedUser: Decodable, Sendable, Identifiable, Equatable {
    let id: String
    let name: String
    let username: String?
    let image: String?
    let blockedAt: Date
}

/// `GET /me/blocked`, most recent first.
struct BlockedUsersResponse: Decodable, Sendable {
    let blocked: [BlockedUser]
}

/// Live `blocks.changed`: everyone you've blocked now (sent after you block or unblock, on any device).
struct BlocksChangedPayload: Decodable, Sendable {
    let blockedUserIds: [String]
}

extension Message {
    /// Shown collapsed as "Message from someone you blocked", with no content, reactions or actions:
    /// a text, shared place or poll by someone you blocked. Group updates, proposals and events stay,
    /// because the group still plans together.
    func isHidden(blocked: Set<String>, me: String?) -> Bool {
        guard let authorId, authorId != me, kind == .text || kind == .poll else { return false }
        return blocked.contains(authorId)
    }

    /// "Report…" in its menu: someone else's text, place or poll that's still there.
    func canReport(me: String?) -> Bool {
        guard let authorId, authorId != me else { return false }
        return (kind == .text || kind == .poll) && !isDeleted
    }
}

extension Message.ReplyPreview {
    /// A quote of a text, place or poll (still there) by someone you blocked.
    func isBlocked(blocked: Set<String>, me: String?) -> Bool {
        guard let authorId, authorId != me, kind == .text || kind == .poll, !deleted else { return false }
        return blocked.contains(authorId)
    }

    /// The quote's line, or "Blocked message" when it's by someone you blocked.
    func snippet(blocked: Set<String>, me: String?) -> String {
        isBlocked(blocked: blocked, me: me) ? "Blocked message" : snippet
    }
}
