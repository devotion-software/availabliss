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
- **Reopen** a closed report to look again.

Who closed a report, when and the note are kept on it. Every staff action is also
logged (`[staff] …`).

## Evidence

A report keeps a snapshot of the message. If its author deletes the message while
the report is open, its files are kept (not shown in the chat) so staff can still
open them from the report; they're deleted once the message has no open reports.
Deleting a whole group still deletes everything sent in it.

## Not built yet

- Telling the reporter what happened.
- Deleting an account from `/admin` (suspend instead, or delete it in the database).
