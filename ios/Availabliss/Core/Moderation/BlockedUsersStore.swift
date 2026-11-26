import Foundation
import Observation

/// Who you've blocked, shared by the chat (their messages collapse), the member list and Settings.
/// Loaded at sign-in, kept current from the live `blocks.changed` event and after you block,
/// unblock or report with Also block. Cleared on sign-out.
@MainActor
@Observable
final class BlockedUsersStore {
    /// Everyone you've blocked, by user id.
    private(set) var ids: Set<String> = []
    /// The people behind `ids`, most recent first, for Settings → Blocked people.
    private(set) var people: [BlockedUser] = []
    /// The list has loaded at least once since sign-in.
    private(set) var hasLoaded = false
    @ObservationIgnored private let api: APIClient

    init(api: APIClient) {
        self.api = api
    }

    func isBlocked(_ userId: String?) -> Bool {
        userId.map(ids.contains) ?? false
    }

    /// Fetches the list. An older server without blocking answers 404, which means nobody is
    /// blocked. Throws on other failures (keeping what was there).
    func refresh() async throws {
        do {
            let response = try await api.send(API.Me.blocked())
            people = response.blocked
            ids = Set(response.blocked.map(\.id))
        } catch APIError.notFound(_) {
            people = []
            ids = []
        }
        hasLoaded = true
    }

    /// `refresh` for when nothing can be shown about a failure (sign-in, reconnecting).
    func refreshQuietly() async {
        try? await refresh()
    }

    func block(_ userId: String) async throws {
        try await api.send(API.Me.block(userId: userId))
        ids.insert(userId)
        // Their name and photo come with the list.
        await refreshQuietly()
    }

    func unblock(_ userId: String) async throws {
        try await api.send(API.Me.unblock(userId: userId))
        ids.remove(userId)
        people.removeAll { $0.id == userId }
    }

    /// Sends a report of `userId` (or their message); with `body.block` they're blocked too.
    func report(_ body: ReportBody, userId: String) async throws -> ReportResult {
        let result = try await api.send(API.Reports.create(body))
        if result.blocked, !ids.contains(userId) {
            ids.insert(userId)
            await refreshQuietly()
        }
        return result
    }

    /// Live `blocks.changed`: who's blocked now (from any of your devices).
    func apply(_ payload: BlocksChangedPayload) async {
        let now = Set(payload.blockedUserIds)
        guard now != ids else { return }
        let added = !now.subtracting(people.map(\.id)).isEmpty
        ids = now
        people.removeAll { !now.contains($0.id) }
        if added { await refreshQuietly() }
    }

    func reset() {
        ids = []
        people = []
        hasLoaded = false
    }
}
