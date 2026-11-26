import { relations, sql } from 'drizzle-orm';
import {
	mysqlTable,
	varchar,
	text,
	timestamp,
	datetime,
	boolean,
	int,
	json,
	date,
	mysqlEnum,
	index,
	uniqueIndex,
	primaryKey
} from 'drizzle-orm/mysql-core';
import { user } from './auth.schema';
import {
	ATTACHMENT_KINDS,
	CALENDAR_PROVIDERS,
	NOTIFICATION_KINDS,
	REPEATS,
	REPORT_REASONS,
	RESPONSE_KINDS,
	ROLES,
	type Requirement,
	type Rhythm,
	type MessageLocation,
	type WalletPass,
	type Weekday
} from '../../types';

const id = () => varchar('id', { length: 36 }).primaryKey();
const userRef = (name = 'user_id') =>
	varchar(name, { length: 36 })
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' });
const instant = (name: string) => timestamp(name, { fsp: 3 });
/**
 * For times that can be years ahead: TIMESTAMP stops at 2038-01-19. Read and
 * written as UTC (the pool sets `timezone: 'Z'`).
 */
const farInstant = (name: string) => datetime(name, { fsp: 3, mode: 'date' });
const createdAt = () => instant('created_at').defaultNow().notNull();
const updatedAt = () =>
	instant('updated_at')
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull();

// ─── Calendars ────────────────────────────────────────────────────────────
// One row per linked account (Google, Microsoft, CalDAV) or per device that
// uploads busy time from on-device calendars.
export const calendarConnections = mysqlTable(
	'calendar_connections',
	{
		id: id(),
		userId: userRef(),
		provider: mysqlEnum('provider', CALENDAR_PROVIDERS).notNull(),
		label: varchar('label', { length: 255 }).notNull(),
		// Device installs are identified by a stable id so re-syncs update in place.
		deviceId: varchar('device_id', { length: 64 }),
		// AES-GCM encrypted JSON (OAuth tokens or CalDAV credentials). Never sent to clients.
		credentials: text('credentials'),
		status: mysqlEnum('status', ['ok', 'error', 'reauth_required']).default('ok').notNull(),
		lastError: varchar('last_error', { length: 255 }),
		lastSyncedAt: instant('last_synced_at'),
		// Background sync: when it's next due (null = now) and failures in a row, for back-off.
		nextSyncAt: instant('next_sync_at'),
		failures: int('failures').default(0).notNull(),
		// How far ahead busy time is stored (null = never synced), and when the far
		// tier (past six months) was last fetched for calendars without change tracking.
		coveredUntil: farInstant('covered_until'),
		farSyncedAt: instant('far_synced_at'),
		// CalDAV: when the change tags were last checked between full syncs.
		checkedAt: instant('checked_at'),
		// The label for server-side accounts and null for devices (two phones can share
		// a name), so the unique key below only covers server connections.
		accountLabel: varchar('account_label', { length: 255 }).generatedAlwaysAs(sql`if(provider = 'device', null, label)`, {
			mode: 'stored'
		}),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('calendar_connections_user_idx').on(t.userId),
		index('calendar_connections_next_sync_idx').on(t.nextSyncAt),
		uniqueIndex('calendar_connections_device_uq').on(t.userId, t.deviceId),
		uniqueIndex('calendar_connections_account_uq').on(t.userId, t.provider, t.accountLabel)
	]
);

export const calendars = mysqlTable(
	'calendars',
	{
		id: id(),
		connectionId: varchar('connection_id', { length: 36 })
			.notNull()
			.references(() => calendarConnections.id, { onDelete: 'cascade' }),
		externalId: varchar('external_id', { length: 255 }).notNull(),
		name: varchar('name', { length: 160 }).notNull(),
		color: varchar('color', { length: 32 }),
		// Whether events in this calendar make the user busy.
		busy: boolean('busy').default(true).notNull(),
		// Where the next sync carries on from: the provider's change tag, or when
		// changes were last fetched. Null until the first full fetch.
		syncCursor: varchar('sync_cursor', { length: 255 }),
		// Change notifications from the provider: our channel id (Google) or the
		// subscription id (Microsoft), Google's resource id (needed to stop a channel),
		// and when it lapses unless renewed.
		pushId: varchar('push_id', { length: 64 }),
		pushResourceId: varchar('push_resource_id', { length: 255 }),
		pushExpiresAt: instant('push_expires_at')
	},
	(t) => [uniqueIndex('calendars_external_uq').on(t.connectionId, t.externalId), uniqueIndex('calendars_push_uq').on(t.pushId)]
);

/** Busy time pulled from a calendar. Titles are never stored. */
export const busyIntervals = mysqlTable(
	'busy_intervals',
	{
		id: id(),
		userId: userRef(),
		calendarId: varchar('calendar_id', { length: 36 })
			.notNull()
			.references(() => calendars.id, { onDelete: 'cascade' }),
		// Opaque hash of the provider's event (or recurring series) id, so a changed
		// event's rows can be replaced on their own. Empty when the source has no ids.
		eventKey: varchar('event_key', { length: 32 }).default('').notNull(),
		start: farInstant('start').notNull(),
		end: farInstant('end').notNull(),
		// The event's name, encrypted (AES-GCM, see crypto.ts). Only ever shown to its owner.
		title: text('title')
	},
	(t) => [
		index('busy_intervals_user_range_idx').on(t.userId, t.start, t.end),
		index('busy_intervals_calendar_idx').on(t.calendarId, t.start),
		index('busy_intervals_event_idx').on(t.calendarId, t.eventKey)
	]
);

/**
 * Calendar events a user said don't make them busy: one occurrence (`start` set) or every
 * occurrence of the series (`start` null), matched on the calendar and the event's opaque key.
 */
export const busyIgnores = mysqlTable(
	'busy_ignores',
	{
		id: id(),
		userId: userRef(),
		calendarId: varchar('calendar_id', { length: 36 })
			.notNull()
			.references(() => calendars.id, { onDelete: 'cascade' }),
		eventKey: varchar('event_key', { length: 64 }).default('').notNull(),
		start: farInstant('start'),
		end: farInstant('end'),
		createdAt: createdAt()
	},
	(t) => [index('busy_ignores_user_idx').on(t.userId), index('busy_ignores_event_idx').on(t.calendarId, t.eventKey)]
);

/** Busy time a user marked by hand ("My time"). */
export const manualBlocks = mysqlTable(
	'manual_blocks',
	{
		id: id(),
		userId: userRef(),
		start: farInstant('start').notNull(),
		end: farInstant('end').notNull(),
		allDay: boolean('all_day').default(false).notNull(),
		repeat: mysqlEnum('repeat', REPEATS).default('none').notNull(),
		until: date('until', { mode: 'string' }),
		note: varchar('note', { length: 120 }),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [index('manual_blocks_user_idx').on(t.userId, t.start)]
);

// ─── Groups ───────────────────────────────────────────────────────────────
export const groups = mysqlTable('groups', {
	id: id(),
	name: varchar('name', { length: 80 }).notNull(),
	color: varchar('color', { length: 8 }).default('t1').notNull(),
	/** The group's photo (our storage URL); null shows the coloured monogram tile. */
	image: varchar('image', { length: 512 }),
	requirement: json('requirement').$type<Requirement>().notNull(),
	createdBy: varchar('created_by', { length: 36 }).references(() => user.id, { onDelete: 'set null' }),
	lastNudgedAt: instant('last_nudged_at'),
	/** When an admin archived the group (it moves to the archived section of the groups list); null = active. */
	archivedAt: instant('archived_at'),
	/** Archive it automatically once its latest event has passed and nothing else is planned (admins choose; off by default). */
	autoArchive: boolean('auto_archive').default(false).notNull(),
	/** How often the group meets, for suggesting the next plan (null: no rhythm). */
	rhythm: json('rhythm').$type<Rhythm | null>(),
	/**
	 * The end of the latest event that has already archived it automatically, or that had passed when someone
	 * unarchived it: it isn't archived automatically again until an event ending after this has passed.
	 */
	autoArchivedThrough: instant('auto_archived_through'),
	createdAt: createdAt(),
	updatedAt: updatedAt()
});

export const groupMembers = mysqlTable(
	'group_members',
	{
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		userId: userRef(),
		role: mysqlEnum('role', ROLES).default('member').notNull(),
		/** The name the member goes by in this group (null: their account name). */
		displayName: varchar('display_name', { length: 80 }),
		joinedAt: instant('joined_at').defaultNow().notNull()
	},
	(t) => [primaryKey({ columns: [t.groupId, t.userId] }), index('group_members_user_idx').on(t.userId)]
);

export const groupInvites = mysqlTable(
	'group_invites',
	{
		id: id(),
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		token: varchar('token', { length: 64 }).notNull().unique(),
		email: varchar('email', { length: 255 }),
		// Invited by username: only this account can join with it.
		invitedUserId: varchar('invited_user_id', { length: 36 }).references(() => user.id, { onDelete: 'cascade' }),
		createdBy: userRef('created_by'),
		/** How many people can join with it (null: no limit). Invites made before this were single-use. */
		maxUses: int('max_uses').default(1),
		/** How many people have joined with it (only ever goes up, and never past `maxUses`). */
		uses: int('uses').default(0).notNull(),
		expiresAt: instant('expires_at').notNull(),
		createdAt: createdAt()
	},
	(t) => [index('group_invites_group_idx').on(t.groupId)]
);

/**
 * People an admin removed from a group: a shared invite link no longer lets them back in (an invite
 * sent to them personally, by email or username, still does, and clears this).
 */
export const groupRemovals = mysqlTable(
	'group_removals',
	{
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		userId: varchar('user_id', { length: 36 })
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		removedAt: createdAt()
	},
	(t) => [primaryKey({ columns: [t.groupId, t.userId] })]
);

/**
 * A member's preferred times for one group: specific dates (`from`–`to`), or repeating
 * weekdays (`days`, empty = any) with an optional time window. Guidelines only: they never
 * block a date, they highlight and rank the times that work.
 */
export const groupPreferences = mysqlTable(
	'group_preferences',
	{
		id: id(),
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		userId: userRef(),
		kind: mysqlEnum('kind', ['dates', 'weekly']).notNull(),
		fromDate: date('from_date', { mode: 'string' }),
		toDate: date('to_date', { mode: 'string' }),
		days: json('days').$type<Weekday[]>().notNull(),
		windowFrom: varchar('window_from', { length: 5 }),
		windowTo: varchar('window_to', { length: 5 }),
		createdAt: createdAt()
	},
	(t) => [index('group_preferences_group_idx').on(t.groupId)]
);

// ─── Proposals & events ───────────────────────────────────────────────────
export const proposals = mysqlTable(
	'proposals',
	{
		id: id(),
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		createdBy: userRef('created_by'),
		title: varchar('title', { length: 120 }),
		location: varchar('location', { length: 160 }),
		note: text('note'),
		start: farInstant('start').notNull(),
		end: farInstant('end').notNull(),
		allDay: boolean('all_day').default(false).notNull(),
		status: mysqlEnum('status', ['open', 'confirmed', 'cancelled']).default('open').notNull(),
		eventId: varchar('event_id', { length: 36 }),
		/** Set when the proposer or an admin confirmed it before everyone had accepted ("Confirm anyway"). */
		confirmedBy: varchar('confirmed_by', { length: 36 }),
		createdAt: createdAt()
	},
	(t) => [index('proposals_group_idx').on(t.groupId, t.status)]
);

export const proposalResponses = mysqlTable(
	'proposal_responses',
	{
		proposalId: varchar('proposal_id', { length: 36 })
			.notNull()
			.references(() => proposals.id, { onDelete: 'cascade' }),
		userId: userRef(),
		response: mysqlEnum('response', RESPONSE_KINDS).default('pending').notNull(),
		// Set when an admin overrode this member's response.
		setBy: varchar('set_by', { length: 36 }),
		// Said they can't make it after it was confirmed, and the proposer or an admin hasn't
		// yet chosen to keep the plan or cancel it.
		droppedOut: boolean('dropped_out').default(false).notNull(),
		updatedAt: updatedAt()
	},
	(t) => [primaryKey({ columns: [t.proposalId, t.userId] })]
);

export const events = mysqlTable(
	'events',
	{
		id: id(),
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		proposalId: varchar('proposal_id', { length: 36 }),
		createdBy: userRef('created_by'),
		title: varchar('title', { length: 120 }).notNull(),
		location: varchar('location', { length: 160 }),
		note: text('note'),
		start: farInstant('start').notNull(),
		end: farInstant('end').notNull(),
		allDay: boolean('all_day').default(false).notNull(),
		/** A cover photo (our storage URL). */
		image: varchar('image', { length: 512 }),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('events_group_idx').on(t.groupId, t.start),
		// One event per confirmed proposal (NULLs, i.e. events made directly, don't clash).
		uniqueIndex('events_proposal_unique').on(t.proposalId)
	]
);

/**
 * Reminders already sent, so each goes once: an event's day-before and hour-before pushes, and the
 * nudge to reply to a proposal. Keyed by when it starts, so a plan that moves is reminded again.
 */
export const sentReminders = mysqlTable(
	'sent_reminders',
	{
		kind: varchar('kind', { length: 16 }).notNull(),
		targetId: varchar('target_id', { length: 36 }).notNull(),
		startsAt: farInstant('starts_at').notNull(),
		sentAt: createdAt()
	},
	(t) => [primaryKey({ columns: [t.kind, t.targetId, t.startsAt] })]
);

/**
 * Each user's secret calendar feed link (webcal). Looked up by a hash of its token, which is kept
 * encrypted to show again; resetting it replaces the row, so an old link stops working.
 */
export const calendarFeeds = mysqlTable('calendar_feeds', {
	userId: varchar('user_id', { length: 36 })
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	/** For finding the feed from its link. */
	tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
	/** The token itself, encrypted, so the link can be shown again. */
	tokenSealed: text('token_sealed').notNull(),
	createdAt: createdAt()
});

/** A group someone muted: no pushes from it until `until` (null = until they unmute). */
export const groupMutes = mysqlTable(
	'group_mutes',
	{
		userId: varchar('user_id', { length: 36 })
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		until: farInstant('until')
	},
	(t) => [primaryKey({ columns: [t.userId, t.groupId] })]
);

// ─── Chat ─────────────────────────────────────────────────────────────────
export const polls = mysqlTable('polls', {
	id: id(),
	groupId: varchar('group_id', { length: 36 })
		.notNull()
		.references(() => groups.id, { onDelete: 'cascade' }),
	createdBy: userRef('created_by'),
	question: varchar('question', { length: 200 }).notNull(),
	multi: boolean('multi').default(false).notNull(),
	closedAt: instant('closed_at'),
	createdAt: createdAt()
});

export const pollOptions = mysqlTable(
	'poll_options',
	{
		id: id(),
		pollId: varchar('poll_id', { length: 36 })
			.notNull()
			.references(() => polls.id, { onDelete: 'cascade' }),
		label: varchar('label', { length: 100 }).notNull(),
		position: int('position').notNull(),
		/** A date poll's option: the time it stands for (null for a text option). */
		start: farInstant('start'),
		end: farInstant('end'),
		allDay: boolean('all_day').default(false).notNull()
	},
	(t) => [index('poll_options_poll_idx').on(t.pollId)]
);

export const pollVotes = mysqlTable(
	'poll_votes',
	{
		optionId: varchar('option_id', { length: 36 })
			.notNull()
			.references(() => pollOptions.id, { onDelete: 'cascade' }),
		pollId: varchar('poll_id', { length: 36 })
			.notNull()
			.references(() => polls.id, { onDelete: 'cascade' }),
		userId: userRef(),
		createdAt: createdAt()
	},
	(t) => [primaryKey({ columns: [t.optionId, t.userId] }), index('poll_votes_poll_idx').on(t.pollId)]
);

export const messages = mysqlTable(
	'messages',
	{
		id: id(),
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		// Null for system messages; kept (set null) if the author deletes their account.
		authorId: varchar('author_id', { length: 36 }).references(() => user.id, { onDelete: 'set null' }),
		kind: mysqlEnum('kind', ['text', 'poll', 'proposal', 'event', 'system']).notNull(),
		body: text('body'),
		pollId: varchar('poll_id', { length: 36 }),
		proposalId: varchar('proposal_id', { length: 36 }),
		eventId: varchar('event_id', { length: 36 }),
		// The message this one replies to (same group). No foreign key: messages are only soft-deleted.
		replyToId: varchar('reply_to_id', { length: 36 }),
		// A shared place (a one-off pin, not live): kind 'text' with no body.
		location: json('location').$type<MessageLocation>(),
		// Monotonic per insert so pagination and "read up to" never tie.
		seq: int('seq').autoincrement().notNull().unique(),
		createdAt: createdAt(),
		// Set when the author edits the text.
		editedAt: instant('edited_at'),
		// Set when the author deletes it: the row stays (as "This message was deleted") with its body cleared.
		deletedAt: instant('deleted_at')
	},
	(t) => [index('messages_group_seq_idx').on(t.groupId, t.seq), index('messages_reply_to_idx').on(t.replyToId)]
);

/**
 * Photos, GIFs and files sent in a group's chat. Uploaded first (messageId null, kept
 * for a day), then claimed by the message that sends them. The bytes live in object
 * storage under `storageKey` (and `thumbKey` for a photo's preview) and are only served
 * through signed links (see attachments.ts), never from the public bucket URL.
 */
export const messageAttachments = mysqlTable(
	'message_attachments',
	{
		id: id(),
		groupId: varchar('group_id', { length: 36 })
			.notNull()
			.references(() => groups.id, { onDelete: 'cascade' }),
		messageId: varchar('message_id', { length: 36 }).references(() => messages.id, { onDelete: 'cascade' }),
		// Kept (set null) if the uploader deletes their account, like their messages.
		uploaderId: varchar('uploader_id', { length: 36 }).references(() => user.id, { onDelete: 'set null' }),
		kind: mysqlEnum('kind', ATTACHMENT_KINDS).notNull(),
		name: varchar('name', { length: 255 }).notNull(),
		mime: varchar('mime', { length: 127 }).notNull(),
		size: int('size').notNull(),
		width: int('width'),
		height: int('height'),
		storageKey: varchar('storage_key', { length: 255 }).notNull(),
		thumbKey: varchar('thumb_key', { length: 255 }),
		// A Wallet pass's card details (kind 'pass'); null otherwise.
		pass: json('pass').$type<WalletPass>(),
		// A video's length in seconds (kind 'video'); null otherwise.
		duration: int('duration'),
		// Order within its message.
		position: int('position').default(0).notNull(),
		createdAt: createdAt()
	},
	(t) => [
		index('message_attachments_message_idx').on(t.messageId),
		index('message_attachments_group_idx').on(t.groupId),
		index('message_attachments_pending_idx').on(t.uploaderId, t.createdAt)
	]
);

/** Per-recipient delivery and read state for each message. */
export const messageReceipts = mysqlTable(
	'message_receipts',
	{
		messageId: varchar('message_id', { length: 36 })
			.notNull()
			.references(() => messages.id, { onDelete: 'cascade' }),
		userId: userRef(),
		deliveredAt: instant('delivered_at').notNull(),
		seenAt: instant('seen_at')
	},
	(t) => [primaryKey({ columns: [t.messageId, t.userId] }), index('message_receipts_user_idx').on(t.userId)]
);

/** Emoji reactions to chat messages: one per person per message (reacting again replaces it). */
export const messageReactions = mysqlTable(
	'message_reactions',
	{
		messageId: varchar('message_id', { length: 36 })
			.notNull()
			.references(() => messages.id, { onDelete: 'cascade' }),
		userId: userRef(),
		emoji: varchar('emoji', { length: 64 }).notNull(),
		createdAt: createdAt()
	},
	(t) => [primaryKey({ columns: [t.messageId, t.userId] })]
);

// ─── Moderation ───────────────────────────────────────────────────────────

/** People a user blocked: their messages are hidden from the blocker, and they can't push or nudge them. */
export const userBlocks = mysqlTable(
	'user_blocks',
	{
		blockerId: userRef('blocker_id'),
		blockedId: userRef('blocked_id'),
		createdAt: createdAt()
	},
	(t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index('user_blocks_blocked_idx').on(t.blockedId)]
);

/** What a report captured at the time, so it survives edits and deletion. */
export interface ReportSnapshot {
	/** The reported person's name as the reporter saw it. */
	userName: string | null;
	groupName: string | null;
	message?: {
		kind: string;
		text: string | null;
		createdAt: string;
		attachments: { kind: string; name: string; storageKey: string; thumbKey?: string | null }[];
		location: MessageLocation | null;
	};
}

/**
 * Reports of a message or a person, for the operator to act on. Kept when the reporter, the
 * reported person or the group goes (set null), with what was reported in `snapshot`.
 */
export const reports = mysqlTable(
	'reports',
	{
		id: id(),
		reporterId: varchar('reporter_id', { length: 36 }).references(() => user.id, { onDelete: 'set null' }),
		reportedUserId: varchar('reported_user_id', { length: 36 }).references(() => user.id, { onDelete: 'set null' }),
		groupId: varchar('group_id', { length: 36 }).references(() => groups.id, { onDelete: 'set null' }),
		// No foreign key: messages are only soft-deleted, and the snapshot keeps what it said.
		messageId: varchar('message_id', { length: 36 }),
		reason: mysqlEnum('reason', REPORT_REASONS).notNull(),
		details: text('details'),
		snapshot: json('snapshot').$type<ReportSnapshot>().notNull(),
		status: mysqlEnum('status', ['open', 'dismissed', 'actioned']).default('open').notNull(),
		createdAt: createdAt(),
		resolvedAt: instant('resolved_at'),
		// The staff member who dismissed or acted on it, and what they did or why.
		resolvedBy: varchar('resolved_by', { length: 36 }).references(() => user.id, { onDelete: 'set null' }),
		note: text('note')
	},
	(t) => [index('reports_status_created_idx').on(t.status, t.createdAt), index('reports_reported_user_idx').on(t.reportedUserId)]
);

// ─── Notifications & push ─────────────────────────────────────────────────
export const notifications = mysqlTable(
	'notifications',
	{
		id: id(),
		userId: userRef(),
		groupId: varchar('group_id', { length: 36 }).references(() => groups.id, { onDelete: 'cascade' }),
		kind: mysqlEnum('kind', NOTIFICATION_KINDS).notNull(),
		title: varchar('title', { length: 160 }).notNull(),
		body: varchar('body', { length: 400 }).notNull(),
		data: json('data').$type<Record<string, string>>().notNull(),
		readAt: instant('read_at'),
		createdAt: createdAt()
	},
	(t) => [index('notifications_user_idx').on(t.userId, t.createdAt)]
);

export const devices = mysqlTable(
	'devices',
	{
		id: id(),
		userId: userRef(),
		platform: mysqlEnum('platform', ['ios', 'android']).notNull(),
		token: varchar('token', { length: 512 }).notNull().unique(),
		name: varchar('name', { length: 80 }),
		updatedAt: updatedAt()
	},
	(t) => [index('devices_user_idx').on(t.userId)]
);

// ─── Reference data ───────────────────────────────────────────────────────
/** School holiday dates per local authority, imported with scripts/import-school-holidays.ts. */
export const schoolHolidays = mysqlTable(
	'school_holidays',
	{
		id: id(),
		country: varchar('country', { length: 2 }).notNull(),
		authority: varchar('authority', { length: 64 }).notNull(),
		authorityName: varchar('authority_name', { length: 160 }).notNull(),
		name: varchar('name', { length: 120 }).notNull(),
		start: date('start', { mode: 'string' }).notNull(),
		end: date('end', { mode: 'string' }).notNull()
	},
	// Lookups filter by authority and date range (authority ids are unique across countries).
	(t) => [index('school_holidays_authority_idx').on(t.authority, t.start)]
);

/** Cached public holiday lists from Nager.Date, one row per country and year. */
export const holidayCache = mysqlTable(
	'holiday_cache',
	{
		country: varchar('country', { length: 2 }).notNull(),
		year: int('year').notNull(),
		holidays: json('holidays').$type<{ date: string; name: string; subdivisions: string[] | null }[]>().notNull(),
		fetchedAt: instant('fetched_at').defaultNow().notNull()
	},
	(t) => [primaryKey({ columns: [t.country, t.year] })]
);

// ─── Relations ────────────────────────────────────────────────────────────
export const calendarConnectionRelations = relations(calendarConnections, ({ many }) => ({
	calendars: many(calendars)
}));

export const calendarRelations = relations(calendars, ({ one }) => ({
	connection: one(calendarConnections, { fields: [calendars.connectionId], references: [calendarConnections.id] })
}));

// ─── Timing templates ─────────────────────────────────────────────────────

/** A user's saved group timings ("Weekends in school holidays") to reuse for new groups. */
export const requirementTemplates = mysqlTable(
	'requirement_templates',
	{
		id: id(),
		userId: userRef(),
		name: varchar('name', { length: 60 }).notNull(),
		requirement: json('requirement').$type<Requirement>().notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [index('requirement_templates_user_idx').on(t.userId)]
);

// ─── Merged accounts ──────────────────────────────────────────────────────

/**
 * Accounts merged into another one (linking an Apple / Google sign-in that had
 * its own account). Outside systems that still know the old id, like
 * RevenueCat's app user id, resolve through here to the account that remains.
 */
export const userAliases = mysqlTable('user_aliases', {
	oldUserId: varchar('old_user_id', { length: 36 }).primaryKey(),
	userId: userRef(),
	createdAt: createdAt()
});

// ─── Plans ────────────────────────────────────────────────────────────────

/**
 * Pro entitlement, mirrored from RevenueCat (App Store, Play Store and web
 * purchases through Stripe). No row, or `proUntil` in the past, means free.
 */
export const userPlans = mysqlTable('user_plans', {
	userId: varchar('user_id', { length: 36 })
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	/** When Pro runs out; null with `lifetime` for one-off purchases. */
	proUntil: instant('pro_until'),
	lifetime: boolean('lifetime').default(false).notNull(),
	/** app_store, play_store, stripe, rc_billing, promotional … as RevenueCat reports it. */
	store: varchar('store', { length: 32 }),
	productId: varchar('product_id', { length: 128 }),
	/** The subscription won't renew (cancelled), but stays active until proUntil. */
	willRenew: boolean('will_renew').default(true).notNull(),
	updatedAt: updatedAt()
});

export const groupRelations = relations(groups, ({ many }) => ({
	members: many(groupMembers)
}));

export const groupMemberRelations = relations(groupMembers, ({ one }) => ({
	group: one(groups, { fields: [groupMembers.groupId], references: [groups.id] }),
	user: one(user, { fields: [groupMembers.userId], references: [user.id] })
}));

export const proposalRelations = relations(proposals, ({ many }) => ({
	responses: many(proposalResponses)
}));

export const proposalResponseRelations = relations(proposalResponses, ({ one }) => ({
	proposal: one(proposals, { fields: [proposalResponses.proposalId], references: [proposals.id] })
}));

export const pollRelations = relations(polls, ({ many }) => ({
	options: many(pollOptions)
}));

export const pollOptionRelations = relations(pollOptions, ({ one }) => ({
	poll: one(polls, { fields: [pollOptions.pollId], references: [polls.id] })
}));
