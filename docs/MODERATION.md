# Moderation

People can report a chat message or a person, and block people
([API.md, Reporting and blocking](API.md)). The App Store and Google Play expect
reports to be acted on **within 24 hours**.

## Setup

| Variable        | What it does                                                                                 |
| --------------- | -------------------------------------------------------------------------------------------- |
| `REPORTS_EMAIL` | Each new report is emailed here (who, what, the message, the report id). Unset: only logged. |
| `STAFF_EMAILS`  | Comma-separated account emails that can open `/admin`. Anyone else gets a 404 there.         |

## Working through reports

Open **`/admin/reports`** (signed in as a staff account). Open reports are listed
oldest first, with how long each has waited; ones over 24 hours are flagged.

A report shows who was reported (and how many reports there are about them), who
reported it, the group, a snapshot of the message as it was when reported (text,
files and any shared place) and what the reporter said. Then:

- **Dismiss, nothing wrong**: closes it with an optional note.
- **Close as handled**: you dealt with it some other way (say how in the note).
- **Delete the message**: it shows as deleted for everyone in the group (a poll
  disappears on iOS), and the report closes as actioned.
- **Suspend**: signs them out on every device at once and refuses every sign-in
  ("This account is suspended…") until you **Unsuspend** them from any of their
  reports. Their messages stay in their groups. The report closes as actioned.
- **Warn**: sends them a message from "the Availabliss team" (in Activity, as a
  push and by email). There's a standard warning you can edit. They aren't told
  who reported them. Closes the report as actioned.
- **Delete account**: deletes the account and its data as if they'd done it
  themselves (groups they own pass to someone else; their messages stay as from a
  deleted account). Not for staff accounts. Suspending can be undone; this can't.
- **Reopen** a closed report to look again.

**Tell the reporter what happened** is ticked by default: when you close a report
they get a "Thanks for your report" message (Activity, push and email) saying
either that you took action, or that you didn't find anything against the rules.
It never says what was done.

Above the actions, **Around it in the chat** shows the messages either side of
the reported one, as the chat is now.

Who closed a report, when and the note are kept on it. Every staff action is also
logged (`[staff] …`).

## Evidence

A report keeps a snapshot of the message. If its author deletes the message while
the report is open, its files are kept (not shown in the chat) so staff can still
open them from the report; they're deleted once the message has no open reports.
Deleting a whole group still deletes everything sent in it.
