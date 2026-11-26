import SwiftUI

/// What's being reported: someone's message in the chat, or a person from a group's member list.
struct ReportTarget: Identifiable {
    enum Subject {
        case message(id: String)
        /// A person, in the group it happened in.
        case person(groupId: String)
    }

    let subject: Subject
    /// Who's reported (the message's author).
    let userId: String
    /// Their name as the group shows it.
    let name: String

    var firstName: String { name.split(separator: " ").first.map(String.init) ?? name }

    var id: String {
        switch subject {
        case .message(let id): "message-\(id)"
        case .person(let groupId): "person-\(groupId)-\(userId)"
        }
    }

    static func message(_ message: Message, author: Member?) -> ReportTarget? {
        guard let authorId = message.authorId else { return nil }
        return ReportTarget(subject: .message(id: message.id), userId: authorId, name: author?.name ?? "Someone")
    }

    static func person(_ member: Member, groupId: String) -> ReportTarget {
        ReportTarget(subject: .person(groupId: groupId), userId: member.userId, name: member.name)
    }

    /// The request body for `reason`, the optional `details` and Also block.
    func body(reason: ReportReason, details: String, block: Bool) -> ReportBody {
        let trimmed = details.trimmingCharacters(in: .whitespacesAndNewlines)
        var body = ReportBody(reason: reason, details: trimmed.isEmpty ? nil : String(trimmed.prefix(ReportBody.maxDetails)), block: block ? true : nil)
        switch subject {
        case .message(let id):
            body.messageId = id
        case .person(let groupId):
            body.userId = userId
            body.groupId = groupId
        }
        return body
    }
}

/// Report a message or a person: why (a reason to pick), anything else to say, and Also block.
/// The team looks at reports within 24 hours. On success it closes and hands back the toast to show.
struct ReportSheet: View {
    let target: ReportTarget
    let onSent: (_ toast: String) -> Void
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    @State private var reason: ReportReason?
    @State private var details = ""
    @State private var alsoBlock = false
    @State private var isSending = false
    @State private var error: String?
    /// Read once, so blocking from here doesn't hide the toggle while the sheet closes.
    @State private var wasBlocked: Bool?

    private var title: String {
        switch target.subject {
        case .message: "Report message"
        case .person: "Report \(target.name)"
        }
    }

    var body: some View {
        BottomSheet(title: title) {
            Text(caption)
                .bodyFont(14)
                .foregroundStyle(theme.muted)
                .fixedSize(horizontal: false, vertical: true)
            reasons
            VStack(alignment: .leading, spacing: 6) {
                Text("Anything else we should know?").sectionLabelStyle()
                TextField("", text: $details, prompt: Text("Optional").foregroundStyle(theme.muted), axis: .vertical)
                    .lineLimit(3...6)
                    .bodyFont(15)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 12)
                    .surfaceBackground(cornerRadius: 14, border: theme.line2)
                    .onChange(of: details) { _, value in
                        if value.count > ReportBody.maxDetails { details = String(value.prefix(ReportBody.maxDetails)) }
                    }
                    .accessibilityLabel("Anything else we should know? Optional")
                    .disabled(isSending)
            }
            if wasBlocked == false {
                Toggle(isOn: $alsoBlock) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Also block \(target.firstName)").bodyFont(15, .medium)
                        Text("You won\u{2019}t see their messages or get notifications from them.")
                            .bodyFont(12, relativeTo: .caption)
                            .foregroundStyle(theme.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .toggleStyle(.glassSwitch)
                .disabled(isSending)
            }
            Button {
                Task { await send() }
            } label: {
                LoadingLabel(title: "Send", systemImage: "paperplane", isLoading: isSending)
            }
            .buttonStyle(.accent)
            .disabled(reason == nil || isSending)
        }
        .onAppear { if wasBlocked == nil { wasBlocked = app.blocks.isBlocked(target.userId) } }
        .errorAlert($error)
    }

    private var caption: String {
        switch target.subject {
        case .message: "Tell us what\u{2019}s wrong with \(target.firstName)\u{2019}s message. We\u{2019}ll look at it within 24 hours."
        case .person: "Tell us what\u{2019}s wrong. We\u{2019}ll look at it within 24 hours."
        }
    }

    /// One reason to pick, as a list of radio rows.
    private var reasons: some View {
        VStack(spacing: 0) {
            ForEach(ReportReason.allCases) { option in
                Button {
                    reason = option
                } label: {
                    HStack(spacing: 12) {
                        Text(option.label)
                            .bodyFont(15, .semibold)
                            .foregroundStyle(theme.ink)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 4)
                        Image(systemName: reason == option ? "checkmark.circle.fill" : "circle")
                            .font(.system(size: 20))
                            .foregroundStyle(reason == option ? theme.accentInk : theme.muted)
                            .accessibilityHidden(true)
                    }
                    .frame(minHeight: 52)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(isSending)
                .accessibilityAddTraits(reason == option ? .isSelected : [])
                if option != ReportReason.allCases.last { Rectangle().fill(theme.line).frame(height: 1) }
            }
        }
        .padding(.horizontal, 14)
        .glass(cornerRadius: 20)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Reason")
    }

    private func send() async {
        guard let reason, !isSending else { return }
        isSending = true
        defer { isSending = false }
        let block = alsoBlock && wasBlocked == false
        do {
            let result = try await app.blocks.report(target.body(reason: reason, details: details, block: block), userId: target.userId)
            var toast = "Thanks for reporting. We\u{2019}ll look at it within 24 hours."
            if result.blocked, wasBlocked == false { toast += " \(target.firstName) is blocked." }
            dismiss()
            onSent(toast)
        } catch  where !error.isCancellation {
            self.error = error.userMessage
        } catch {}
    }
}
