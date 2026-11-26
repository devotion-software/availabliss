/**
 * Shapes returned by the /api/v1 JSON API. Shared by the server (which builds
 * them) and the web client (which renders them). Keep in sync with docs/API.md.
 */

export const ROLES = ['owner', 'admin', 'member'] as const;
export type Role = (typeof ROLES)[number];

export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const COLOR_THEMES = ['dawn', 'lagoon', 'sunset', 'orchid', 'grove'] as const;
export type ColorTheme = (typeof COLOR_THEMES)[number];

export const TILE_COLORS = ['t1', 't2', 't3', 't4', 't5'] as const;
export type TileColor = (typeof TILE_COLORS)[number];

export const CALENDAR_PROVIDERS = ['google', 'microsoft', 'caldav', 'device'] as const;
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];

export const REPEATS = ['none', 'daily', 'weekdays', 'weekly', 'fortnightly', 'monthly', 'monthlyWeekday', 'yearly'] as const;
/**
 * How a block repeats. `monthly` is the same date each month (skipped in months without it);
 * `monthlyWeekday` the same weekday of the month (e.g. the 2nd Tuesday, or the last one if it
 * started in a month's last seven days); `yearly` the same date each year (29 Feb: leap years only).
 */
export type Repeat = (typeof REPEATS)[number];

export const RESPONSE_KINDS = ['pending', 'accepted', 'maybe', 'declined'] as const;
/**
 * A reply to a proposal. `maybe` is a soft yes ("I can make it if I must"): counted apart from
 * `accepted`, and it doesn't count towards everyone being in, so a proposal only confirms itself
 * when every reply is a firm yes (the proposer or an admin can still confirm anyway). Treat values
 * you don't know as `pending`.
 */
export type ResponseKind = (typeof RESPONSE_KINDS)[number];

/** Weekday index, 0 = Monday … 6 = Sunday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface DateRange {
	/** Inclusive YYYY-MM-DD. */
	from: string;
	/** Inclusive YYYY-MM-DD. */
	to: string;
}

export interface TimeWindow {
	/** HH:MM */
	from: string;
	/** HH:MM */
	to: string;
}

export type RequirementLength =
	| {
			type: 'duration';
			/** The slot's length, e.g. 120 = 2 hours. */
			minutes: number;
	  }
	| {
			type: 'days';
			/** Whole consecutive days (7 = a week). */
			count: number;
	  }
	| {
			type: 'span';
			startDay: Weekday;
			/** HH:MM, e.g. Fri 18:00 → Sun 23:59 for a weekend. */
			startTime: string;
			endDay: Weekday;
			/** HH:MM */
			endTime: string;
			/** Extra weeks between the start and end day: 0 = same week, 1 = "Tue → following Thu", 3 = "Tue → Thu 3 weeks later", up to 4. */
			weeksLater: number;
	  };

export interface Requirement {
	length: RequirementLength;
	/** Daily time window, e.g. evenings 18:00–23:59; null = the whole day. */
	window: TimeWindow | null;
	/** Allowed weekdays; empty = any. Ignored for `span`. */
	days: Weekday[];
	/** Include bank holidays (the owner's region): allowed whatever `days` says, and a span stretches over adjacent ones (Good Friday starts a Fri-evening span on Thursday evening; Easter Monday ends a Sun-night span on Monday night). */
	bankHolidays: boolean;
	/** Only inside school holidays (`schoolAuthority`'s, or `customSchoolHolidays`). */
	schoolHolidaysOnly: boolean;
	schoolAuthority: string | null;
	customSchoolHolidays: DateRange[];
	/** The search window. */
	range: DateRange;
	/** If non-empty, only these date ranges are considered (repeats of an identical range are dropped on save). */
	dates: DateRange[];
	/** IANA zone the times above are in. */
	timezone: string;
	/**
	 * "Most of us are free": a time works when at least this many of the required members (synced,
	 * not optional) are free. Null or absent: everyone.
	 */
	quorum?: number | null;
	/** Members who never stop a time from working (they're shown as missing when busy). */
	optionalMemberIds?: string[];
}

export interface User {
	id: string;
	name: string;
	email: string;
	/** Lowercase, without the "@". Every account gets one when it's made (null only briefly for older accounts). */
	username: string | null;
	/** A signed /media link (works 7–8 days and stays the same all day, so cache by URL), or a sign-in provider's own picture URL; null for none. */
	image: string | null;
	themeMode: ThemeMode;
	colorTheme: ColorTheme;
	/** ISO 3166-1 alpha-2, e.g. "GB". */
	country: string | null;
	/** ISO 3166-2, e.g. "GB-ENG". */
	subdivision: string | null;
	/** An id from GET /regions/school-authorities. */
	schoolAuthority: string | null;
	/** IANA zone, e.g. "Europe/London". */
	timezone: string;
	/** False until the sign-up wizard is finished. */
	onboarded: boolean;
	/** Minutes counted as busy before and after each busy time when finding free slots and clashes (0 = none). Not applied in GET /me/busy. */
	busyBufferMinutes: BusyBufferMinutes;
	/** Pushes before a confirmed plan you're going to: the day before, an hour before, both or none. */
	eventReminders: EventReminders;
	/** Shows "Add to calendar" on plans (off for people who subscribe to their plans instead). */
	showAddToCalendar: boolean;
	/** Groups you create start with auto-archive on (archived once their latest plan has passed). Off by default. */
	autoArchiveNewGroups: boolean;
}

export const NOTIFICATION_CATEGORIES = ['chat', 'proposals', 'plans', 'reminders', 'nudges'] as const;
/**
 * Kinds of push you can turn off, each covering some notification kinds (NOTIFICATION_CATEGORY_KINDS):
 * chat = message; proposals = proposal.created, proposal.changed; plans = proposal.confirmed,
 * event.created; reminders = reminder; nudges = nudge.
 */
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export interface NotificationSettings {
	/** Categories whose pushes (and emails) are off. Activity still lists everything. */
	off: NotificationCategory[];
	/** No pushes between these local times (in your time zone, may wrap midnight), e.g. 22:00–07:00; null for none. With `catchUp`, when they end one push (`kind: 'quiet.summary'`, with `groupId` if it was all one group) says how many updates came in meanwhile that are still unread. */
	quietHours: { from: string; to: string; catchUp: boolean } | null;
	/** Groups you've muted (active mutes only): no pushes from them until `until` (null = until you unmute). */
	mutes: { groupId: string; until: string | null }[];
}

export const EVENT_REMINDERS = ['both', 'day', 'hour', 'off'] as const;
export type EventReminders = (typeof EVENT_REMINDERS)[number];

/** The buffers on offer around busy time ("None", 15 min, 30 min, 1 hour, 2 hours). */
export const BUSY_BUFFER_MINUTES = [0, 15, 30, 60, 120] as const;
export type BusyBufferMinutes = (typeof BUSY_BUFFER_MINUTES)[number];

export interface Member {
	userId: string;
	/** The name they go by in this group: `nameInGroup` when set, else their account name, or their email address if they've set no name. */
	name: string;
	/** The name they chose for this group, or null to use their account name. */
	nameInGroup: string | null;
	image: string | null;
	role: Role;
	/** Has connected a calendar or marked any busy time by hand. */
	synced: boolean;
	joinedAt: string;
}

/** What one slot is called: "2 weekends work", "14 dates fit this timing". */
export type SlotNoun = 'weekend' | 'evening' | 'day' | 'week' | 'date' | 'slot';

export interface MemberPreview {
	userId: string;
	name: string;
	image: string | null;
}

/** Drives the badge on the groups list: `matches` is e.g. "2 weekends work". */
export type GroupStatus =
	| { kind: 'matches'; count: number; noun: SlotNoun }
	| { kind: 'needs_reply'; proposalId: string }
	| { kind: 'confirmed'; eventId: string; start: string }
	| { kind: 'searching' };

export interface GroupSummary {
	id: string;
	name: string;
	color: TileColor;
	/** 1–3 characters, shown on the tile without a photo. */
	monogram: string;
	/** The group's photo, shown instead of the monogram tile; null for none. */
	image: string | null;
	role: Role;
	/** Archived by an admin: listed in the groups list's collapsed Archived section. */
	archived: boolean;
	memberCount: number;
	syncedCount: number;
	/** The timing in words, e.g. "A weekend · Fri 18:00 → Sun · Nov – Jan". */
	requirementSummary: string;
	/** Drives the badge on the groups list. */
	status: GroupStatus;
	unreadCount: number;
	/** The first 5 members, for avatar stacks. */
	memberPreview: MemberPreview[];
}

export interface Group extends Omit<GroupSummary, 'status' | 'unreadCount' | 'memberPreview'> {
	requirement: Requirement;
	members: Member[];
	/** Archived automatically once its latest event has passed and nothing else is planned (admins choose). */
	autoArchive: boolean;
	/** How often the group meets ("roughly monthly"), used to suggest the next plan; null for none. */
	rhythm: Rhythm | null;
	createdAt: string;
}

export const RHYTHMS = ['week', 'two-weeks', 'three-weeks', 'month', 'two-months', 'three-months', 'six-months', 'year'] as const;
export interface Rhythm {
	every: (typeof RHYTHMS)[number];
	/** After each plan, post "Same again?" in the chat with the next free time near the rhythm. */
	prompt: boolean;
}

export interface BusyInterval {
	start: string;
	end: string;
	source: 'calendar' | 'manual';
	/** The calendar's name (calendar busy) or the block's note (manual). Only ever sent to its owner. */
	label: string | null;
	calendarId: string | null;
	blockId: string | null;
	/** Calendar busy: the event's name, when the calendar gives one. Stored encrypted; only ever sent to its owner. */
	title?: string | null;
	/** Calendar busy: the event's opaque key ('' when the calendar gives no ids). */
	eventKey?: string;
	/** Calendar busy: the event repeats (so "not busy" can cover every occurrence). */
	recurring?: boolean;
	/** Set when you've marked this event not busy: the id to undo it with. It doesn't count as busy. */
	ignoreId?: string | null;
}

export interface CalendarConnection {
	id: string;
	provider: CalendarProvider;
	/** "you@gmail.com", "iCloud", "Sam's iPhone". */
	label: string;
	status: 'ok' | 'error' | 'reauth_required';
	lastSyncedAt: string | null;
	calendars: { id: string; name: string; color: string | null; busy: boolean }[];
	/** Phone calendars: how far ahead the app should read (ISO instant). Null for server calendars. */
	syncUntil: string | null;
}

export interface ManualBlock {
	id: string;
	/** The first occurrence. */
	start: string;
	end: string;
	allDay: boolean;
	repeat: Repeat;
	/** YYYY-MM-DD, the last date a repeat can occur; null = forever. */
	until: string | null;
	/** Private to the owner. */
	note: string | null;
}

export type DayStatus = 'hidden' | 'busy' | 'free' | 'match';
export type SlotPosition = 'start' | 'middle' | 'end' | 'single';

export interface AvailabilityDay {
	date: string;
	/** `hidden` = can't be part of any slot; `match` = a time that works. */
	status: DayStatus;
	/** Synced members busy during the relevant window that day. */
	busyMemberIds: string[];
	/** For drawing multi-day slots as one band. */
	slotPosition: SlotPosition | null;
	/** A bank or school holiday's name. */
	holiday: string | null;
	/** A bank holiday in the group owner's region (`holiday` is then its name); left out otherwise. */
	bankHoliday?: true;
	/** Members whose preferences this day's time that works fits (only on `match` days). */
	preferredBy?: string[];
	/** A `match` day whose best time only meets the group's quorum (someone's missing). */
	partial?: boolean;
}

export interface Slot {
	start: string;
	end: string;
	/** e.g. "Fri 13 – Sun 15 Nov". */
	label: string;
	/** Members whose preferences this slot fits. */
	preferredBy?: string[];
	/** Pro: the "best date" score (higher is better), weighing preferences and who's compromised before. */
	score?: number;
	/** Pro: people this time suits who've compromised in the group's recent plans. */
	fairFor?: string[];
	/** Synced members busy at this time, optional members included (with a quorum or optional members); empty when everyone's free. Rank slots with fewer missing first. */
	missingMemberIds?: string[];
}

/** A member's preferred time for a group. A guideline: it never blocks a date. */
export interface GroupPreference {
	id: string;
	userId: string;
	/** `dates`: from–to (inclusive dates). `weekly`: the weekdays (empty = any), optionally within a window. */
	kind: 'dates' | 'weekly';
	from: string | null;
	to: string | null;
	days: Weekday[];
	window: { from: string; to: string } | null;
	/** "Weekends after 16:00", "12 – 14 Dec". */
	label: string;
}

export interface Availability {
	/** YYYY-MM-DD */
	from: string;
	/** YYYY-MM-DD */
	to: string;
	/** Weekday columns worth drawing (others can never match). */
	visibleWeekdays: Weekday[];
	/** One per date in [from, to]. */
	days: AvailabilityDay[];
	/** Every slot that works, sorted by start. */
	slots: Slot[];
	syncedCount: number;
	memberCount: number;
	/** Members who haven't synced yet (ignored when finding times). */
	pendingMemberIds: string[];
	/** Synced members whose calendars are only checked up to `until` (ISO instant), before the end of this range: later days may hide clashes, and they count as free there. */
	checkedUntil: { userId: string; until: string }[];
}

export interface Interval {
	start: string;
	end: string;
}

export interface DayAvailability {
	date: string;
	/** The part of the day the requirement cares about. */
	window: Interval | null;
	/** Each member's busy time, merged; `pending` = not synced. Calendar and hand-marked busy look the same: `manual` is always false (kept so older apps still decode). */
	members: { userId: string; pending: boolean; busy: (Interval & { manual: boolean })[] }[];
	/** When every synced member is free. */
	everyoneFree: Interval[];
	/** With a quorum or optional members: when enough of the group is free (includes everyoneFree). */
	mostFree?: Interval[];
}

export interface ProposalResponse {
	userId: string;
	response: ResponseKind;
	setBy: string | null;
	updatedAt: string;
	/** Confirmed proposals: said they can't make it after it was confirmed, not yet reviewed (see `needsReview`). */
	droppedOut: boolean;
}

export interface Proposal {
	id: string;
	groupId: string;
	title: string | null;
	location: string | null;
	note: string | null;
	start: string;
	end: string;
	allDay: boolean;
	status: 'open' | 'confirmed' | 'cancelled';
	createdBy: string;
	createdAt: string;
	/** The event, once confirmed. */
	eventId: string | null;
	/**
	 * Confirmed proposals: who confirmed it before everyone had accepted ("Confirm anyway"),
	 * null when it confirmed itself because everyone accepted.
	 */
	confirmedBy: string | null;
	responses: ProposalResponse[];
	/**
	 * Confirmed proposals: someone who was coming can't make it any more, and the proposer or an
	 * admin hasn't yet chosen to keep the plan (`POST /proposals/:id/keep`) or cancel it.
	 */
	needsReview: boolean;
	/** Open proposals only: members whose calendars or blocks say they're busy at this time. */
	busyMemberIds: string[];
}

export interface GroupEvent {
	id: string;
	groupId: string;
	proposalId: string | null;
	title: string;
	location: string | null;
	note: string | null;
	start: string;
	/** All-day: the exclusive midnight after the last day. */
	end: string;
	allDay: boolean;
	/** A cover photo; null for none. */
	image: string | null;
	createdBy: string;
	createdAt: string;
}

export interface Poll {
	id: string;
	question: string;
	multi: boolean;
	closed: boolean;
	/** A date poll's options each carry `slot` (the time it stands for; the label is made in the group's time zone): show who's busy per option with GET /groups/:id/conflicts. Text polls have none. */
	options: { id: string; label: string; voterIds: string[]; slot?: { start: string; end: string; allDay: boolean } | null }[];
}

export type MessageKind = 'text' | 'poll' | 'proposal' | 'event' | 'system';

export interface Message {
	id: string;
	groupId: string;
	/** Null for system messages (group updates). */
	authorId: string | null;
	kind: MessageKind;
	body: string | null;
	poll: Poll | null;
	proposalId: string | null;
	eventId: string | null;
	createdAt: string;
	/** When the author last edited the text, or null. */
	editedAt: string | null;
	/** Deleted by its author: shown as "This message was deleted" (body is null). */
	deleted: boolean;
	/** Only on your own messages; `seenBy` in the order they read it. */
	receipt: { delivered: number; seen: number; recipients: number; seenBy: string[] } | null;
	/** A compact preview of the message this one replies to, or null. */
	replyTo: MessageReply | null;
	/** Photos, GIFs and files sent with it, in order (empty for most messages, and once deleted). */
	attachments: Attachment[];
	/**
	 * With attachments, `body` is the caption or (with none) a short summary such as "📷 Photo"
	 * for older apps; `caption` is just the caption, or null. Null for messages without attachments.
	 */
	caption: string | null;
	/** A place shared in the chat (kind 'text', a one-off pin). `body` is then a fallback for older apps; null otherwise and once deleted. */
	location: MessageLocation | null;
	/** Emoji reactions, one per person, grouped by emoji in the order each was first used (empty once deleted). Older apps: treat a missing field as []. */
	reactions: MessageReaction[];
}

/** One emoji on a message and who reacted with it (in the order they did). */
export interface MessageReaction {
	emoji: string;
	userIds: string[];
}

/** A message's reactions after one changed (`PUT`/`DELETE /messages/:id/reaction`, live `message.reactions`). */
/** Why something was reported (POST /reports). */
export const REPORT_REASONS = ['spam', 'harassment', 'inappropriate', 'impersonation', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** What POST /reports returns. */
export interface ReportResult {
	id: string;
	/** True when the reported person is now blocked (`block: true`, or already blocked). */
	blocked: boolean;
}

/** Someone you blocked (GET /me/blocked). */
export interface BlockedUser {
	id: string;
	name: string;
	username: string | null;
	image: string | null;
	blockedAt: string;
}

export interface MessageReactions {
	messageId: string;
	reactions: MessageReaction[];
}

/**
 * A place shared in a chat message: where it is and, if it's a named place, what it's called. The
 * message's `body` is a fallback for older apps ("📍 Name", the address, a Google Maps link, one per
 * line). It can't be edited, only deleted.
 */
export interface MessageLocation {
	/** WGS 84 degrees. */
	lat: number;
	/** WGS 84 degrees. */
	lng: number;
	/** A place's name ("Dishoom Shoreditch"), or null for "my location". */
	name: string | null;
	address: string | null;
	/** How precise a device's position was, in metres; null for a searched place. */
	accuracy: number | null;
}

export const ATTACHMENT_KINDS = ['image', 'gif', 'file', 'pass', 'video'] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

/**
 * A photo, GIF or file in a chat message. URLs are signed and expire after about a week: refetch
 * the message for fresh ones. Sent without a caption, the message's `body` is a summary for older
 * apps ("📷 Photo", "GIF", "📷 3 photos", "📎 Plan.pdf", "📎 2 files", "🎟️ Concert ticket"…).
 */
export interface Attachment {
	id: string;
	/** gif = animated (show `url`); pass = an Apple Wallet pass; video plays (older apps show it as a file). More kinds may come: show an unknown kind as a file. */
	kind: AttachmentKind;
	/** File name, e.g. "Plan.pdf". */
	name: string;
	mime: string;
	/** Bytes of the stored file. */
	size: number;
	/** Pixels, for images and GIFs (null for files). */
	width: number | null;
	height: number | null;
	/** Signed link to the file; no auth header needed. */
	url: string;
	/** A smaller preview for photos (at most 720 px), or a Wallet pass's logo (PNG, at most 480×160); null for GIFs (show `url`, animated) and files. */
	thumbnailUrl: string | null;
	/** For `kind: 'pass'` (an Apple Wallet .pkpass / .pkpasses): what to show on its card. Null otherwise. */
	pass: WalletPass | null;
	/**
	 * For `kind: 'video'`: its length in seconds. `thumbnailUrl` is then its poster (when the app sent
	 * one) and `width` / `height` the poster's. Null for everything else.
	 */
	duration?: number | null;
}

/** A photo or file on a chat's media page, with the message it was sent in. */
export interface GroupMediaItem {
	messageId: string;
	/** Null if the sender has deleted their account. */
	authorId: string | null;
	/** When its message was sent. */
	createdAt: string;
	attachment: Attachment;
}

export type WalletPassStyle = 'boardingPass' | 'eventTicket' | 'coupon' | 'storeCard' | 'generic';

export interface WalletPassField {
	label: string | null;
	/** The text, or with `date` an ISO 8601 UTC date-time to show in the reader's own format. */
	value: string;
	date: boolean;
}

/**
 * Details read from a Wallet pass's pass.json (English text where it is localised): a .pkpass, or a
 * .pkpasses bundle of up to 10 (details are the first one's). The file itself is kept exactly as
 * sent, because it's signed.
 */
export interface WalletPass {
	style: WalletPassStyle;
	/** May be "". */
	organizationName: string;
	/** May be "". */
	description: string;
	logoText: string | null;
	/** With serialNumber, identifies the pass (e.g. to tell whether it is already in Wallet). */
	passTypeIdentifier: string;
	serialNumber: string;
	/** When it is for (the event, the flight…), ISO 8601 UTC, or null. */
	relevantDate: string | null;
	expirationDate: string | null;
	voided: boolean;
	eventName: string | null;
	venue: string | null;
	/** Up to four of its fields, most important first. */
	fields: WalletPassField[];
	/** "#rrggbb", or null for Wallet's default. */
	backgroundColor: string | null;
	foregroundColor: string | null;
	labelColor: string | null;
	/** How many passes the file holds (a .pkpasses bundle; details are the first one's). */
	count: number;
}

/** A message's thread: the first message of its chain of replies, then every reply under it, oldest first. */
export interface MessageThread {
	rootId: string;
	/** The root (found by following `replyTo` up) and every reply under it, oldest first, deleted ones included; at most 200 (the earliest). */
	messages: Message[];
	/** More replies than the server returns (the earliest are kept). */
	truncated: boolean;
}

/** The quoted message shown above a reply, as it is now (edits and deletion included). */
export interface MessageReply {
	id: string;
	authorId: string | null;
	authorName: string | null;
	kind: MessageKind;
	/** One line, at most 140 characters: the text, a poll's question, the attachment summary when there's no caption ("📷 Photo"), or "📍 Name" / "📍 Location" for a place. Null once deleted. */
	text: string | null;
	/** Deleted since: show "Deleted message". */
	deleted: boolean;
}

/** A row of the chats list (GET /chats). */
export interface ChatSummary {
	group: Pick<GroupSummary, 'id' | 'name' | 'color' | 'monogram' | 'image' | 'archived'>;
	/** The latest message as a one-line preview (a group update has no author); null before any. */
	lastMessage: (MessageReply & { createdAt: string }) | null;
	/** Messages from others you haven't seen. */
	unreadCount: number;
	/** When the group was made (orders chats with no messages yet). */
	createdAt: string;
}

export interface MessageInfo {
	messageId: string;
	sentAt: string;
	seen: { userId: string; at: string }[];
	/** Delivered but not seen. */
	delivered: { userId: string; at: string }[];
	/** Not delivered yet. */
	pending: string[];
}

export const NOTIFICATION_KINDS = [
	'proposal.created',
	'proposal.confirmed',
	/** A confirmed plan changed: someone can't make it any more, or it was cancelled. */
	'proposal.changed',
	'nudge',
	'invite.accepted',
	'invite.received',
	'message',
	'event.created',
	/** Your role in a group changed: made an admin, no longer an admin, or handed ownership. `data.role` is the new one. */
	'role.changed',
	/**
	 * A reminder: a confirmed plan is tomorrow or in an hour (`data.eventId`), or a proposal you
	 * haven't replied to is within a day (`data.proposalId`). `data.reminder` is 'day', 'hour' or 'reply'.
	 */
	'reminder',
	/** A message from the Availabliss team: what happened to your report, or a warning about your behaviour. No group. */
	'moderation'
] as const;
/**
 * What an Activity item (and its push) is about. `proposal.changed`: a confirmed plan changed
 * (someone can't make it any more, or it was cancelled). `role.changed`: your role in a group changed
 * (`data.role` is the new one). `reminder`: a confirmed plan is tomorrow or in an hour
 * (`data.eventId`), or a proposal you haven't replied to is within a day (`data.proposalId`);
 * `data.reminder` is 'day', 'hour', 'reply' or 'next' ("Same again?"). `moderation`: a message from the
 * Availabliss team (an outcome of your report, or a warning), with no group. Show kinds you don't know
 * with a generic icon, and open the group (or proposal) from `data`.
 */
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface AppNotification {
	id: string;
	groupId: string | null;
	/** The group's tile colour token (`t1`–`t5`), behind the item's icon; null without a group. */
	groupColor: string | null;
	kind: NotificationKind;
	title: string;
	body: string;
	/** Ids to open it with, e.g. `{ proposalId }`. */
	data: Record<string, string>;
	readAt: string | null;
	createdAt: string;
}

export type LiveEventType =
	| 'message.created'
	| 'message.updated'
	| 'message.receipts'
	| 'message.reactions'
	| 'poll.updated'
	| 'proposal.created'
	| 'proposal.updated'
	| 'proposal.confirmed'
	| 'event.changed'
	| 'group.updated'
	| 'member.changed'
	| 'availability.changed'
	| 'notification.created'
	| 'blocks.changed';

export interface LiveEvent {
	type: LiveEventType;
	groupId: string | null;
	/** The affected resource (Message, Poll, Proposal…): see docs/API.md, Live updates. */
	payload: unknown;
}

/** An invite that can still be used (`GET /groups/:id/invites`). */
export interface GroupInvite {
	id: string;
	/** Who it was emailed to (only they can join with it), or null for a link anyone can use. */
	email: string | null;
	/** Who it was sent to by username (only they can join with it), or null. */
	username: string | null;
	/** The account name of the person it was sent to in Activity (by username or user id), or null. */
	name?: string | null;
	url: string;
	/** How many people can join with it (null: no limit). Always 1 for an invite for one person. */
	maxUses: number | null;
	/** How many people have joined with it so far. */
	uses: number;
	expiresAt: string;
	createdAt: string;
	invitedBy: string;
}

/** Someone found by username (GET /usernames/:username). */
export interface UserSummary {
	id: string;
	username: string;
	name: string;
	image: string | null;
}

export interface UsernameCheck {
	/** As normalised (lowercase, no "@"). */
	username: string;
	/** Why it can't be used as written, or null. */
	problem: string | null;
	/** Free to take (valid and nobody has it, or it's already yours). */
	available: boolean;
	/** Who has it, when someone does (you included). */
	user: UserSummary | null;
}

export interface ApiErrorBody {
	message: string;
	code: 'unauthorized' | 'forbidden' | 'not_found' | 'validation_error' | 'conflict' | 'upgrade_required' | 'rate_limited' | 'server_error';
	issues?: { path: string; message: string }[];
}

/** Sign-in providers that can be linked to an account. */
export type LinkProvider = 'apple' | 'google';

/** GET /me/accounts */
export interface LinkedAccounts {
	/** Apple / Google sign-ins on this account (email always works too), with the address that sign-in uses when known. */
	linked: { provider: LinkProvider; linkedAt: string; email: string | null }[];
	/** Providers this server can link. */
	available: LinkProvider[];
}

/** The account a sign-in already belongs to, shown before merging it into yours. */
export interface MergeCandidate {
	name: string;
	email: string;
	/** How many groups it's in. */
	groups: number;
}

export type PlanTier = 'free' | 'pro';

/** GET /me/plan */
export interface Plan {
	tier: PlanTier;
	/** When Pro ends (or renews); null on free or lifetime. */
	proUntil: string | null;
	lifetime: boolean;
	willRenew: boolean;
	/** Where it was bought: app_store, play_store, stripe, rc_billing, promotional. */
	store: string | null;
	/** Groups you can own on this plan; null is unlimited. */
	groupLimit: number | null;
	groupsOwned: number;
	canCreateGroup: boolean;
	/** RevenueCat public SDK keys, null when billing isn't set up (hide purchase UI). */
	purchase: { ios: string | null; android: string | null; web: string | null; entitlement: string };
	/** The optional AI planner: `available` = set up on this server; `included` = usable on this plan (Pro). */
	aiPlanner: { available: boolean; included: boolean };
}

/** A saved timing to reuse when creating groups. */
export interface RequirementTemplate {
	id: string;
	name: string;
	requirement: Requirement;
	createdAt: string;
}

/** POST /groups/:id/planner (Pro): a suggested time, ideas and a plan. */
export interface PlannerResult {
	best: { slot: Slot; why: string };
	/** Up to 3. */
	alternatives: { slot: Slot; why: string }[];
	ideas: { title: string; description: string }[];
	checklist: string[];
	/** Prefill for "Propose this". */
	proposalTitle: string;
	/** Prefill for "Propose this". */
	proposalNote: string;
}
