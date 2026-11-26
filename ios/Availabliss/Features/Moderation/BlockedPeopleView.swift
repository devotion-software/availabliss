import SwiftUI

/// Settings → Blocked people: everyone you've blocked, most recent first, each with Unblock.
struct BlockedPeopleView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.theme) private var theme
    @State private var loadError: String?
    @State private var error: String?
    @State private var toast: String?
    /// Being unblocked, so its button shows progress.
    @State private var unblocking: String?

    private var blocks: BlockedUsersStore { app.blocks }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                ScreenHeader(title: "Blocked people", onBack: { app.router.pop() })
                Text("You don\u{2019}t see messages from people you block, and they don\u{2019}t notify you. They aren\u{2019}t told, and you both stay in your groups.")
                    .bodyFont(13, relativeTo: .subheadline)
                    .foregroundStyle(theme.muted)
                    .fixedSize(horizontal: false, vertical: true)
                content
            }
            .padding(.horizontal, 20)
            .padding(.top, 20)
            .padding(.bottom, 24)
        }
        .screenBackground(OrbLayout.appearance)
        .foregroundStyle(theme.ink)
        .chromeless()
        .task { await load() }
        .errorAlert($error)
        .toast($toast)
    }

    @ViewBuilder private var content: some View {
        if !blocks.people.isEmpty {
            GlassList(data: blocks.people, id: \.id, rowMinHeight: 64) { person in
                BlockedPersonRow(person: person, isUnblocking: unblocking == person.id) {
                    Task { await unblock(person) }
                }
            }
        } else if let loadError, !blocks.hasLoaded {
            StatusView(kind: .error(loadError, retry: { Task { await load() } }))
        } else if !blocks.hasLoaded {
            StatusView(kind: .loading)
        } else {
            StatusView(
                kind: .empty(
                    title: "You haven\u{2019}t blocked anyone.", message: "To block someone, open a group\u{2019}s members and tap … next to their name.",
                    systemImage: "hand.raised")
            )
            .glass(cornerRadius: 24)
        }
    }

    private func load() async {
        loadError = nil
        do {
            try await blocks.refresh()
        } catch  where !error.isCancellation {
            loadError = error.userMessage
        } catch {}
    }

    private func unblock(_ person: BlockedUser) async {
        guard unblocking == nil else { return }
        unblocking = person.id
        defer { unblocking = nil }
        do {
            try await blocks.unblock(person.id)
            toast = "\(person.name) is unblocked"
        } catch {
            self.error = error.userMessage
        }
    }
}

private struct BlockedPersonRow: View {
    let person: BlockedUser
    let isUnblocking: Bool
    let unblock: () -> Void
    @Environment(\.theme) private var theme

    var body: some View {
        HStack(spacing: 12) {
            Avatar(name: person.name, imageURL: person.image, color: theme.tile(forUser: person.id))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(person.name).bodyFont(15, .semibold).lineLimit(1)
                if let username = person.username {
                    Text("@\(username)").bodyFont(12, relativeTo: .caption).foregroundStyle(theme.muted).lineLimit(1)
                }
            }
            .accessibilityElement(children: .combine)
            Spacer(minLength: 4)
            Button(action: unblock) {
                if isUnblocking {
                    ProgressView().controlSize(.small).frame(minWidth: 64)
                } else {
                    Text("Unblock").bodyFont(13, .semibold, relativeTo: .subheadline).foregroundStyle(theme.accentInk)
                }
            }
            .buttonStyle(.plain)
            .frame(minHeight: 44)
            .disabled(isUnblocking)
            .accessibilityLabel("Unblock \(person.name)")
        }
        .padding(.vertical, 6)
    }
}
