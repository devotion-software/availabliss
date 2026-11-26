import { relations } from 'drizzle-orm';
import { mysqlTable, varchar, text, timestamp, boolean, int, index, json } from 'drizzle-orm/mysql-core';

export const user = mysqlTable('user', {
	id: varchar('id', { length: 36 }).primaryKey(),
	name: varchar('name', { length: 255 }).notNull(),
	email: varchar('email', { length: 255 }).notNull().unique(),
	// Lowercase handle people can invite by. Null only until one is assigned (see assignUsername).
	username: varchar('username', { length: 32 }).unique(),
	emailVerified: boolean('email_verified').default(false).notNull(),
	image: text('image'),
	createdAt: timestamp('created_at', { fsp: 3 }).defaultNow().notNull(),
	updatedAt: timestamp('updated_at', { fsp: 3 })
		.defaultNow()
		.$onUpdate(() => /* @__PURE__ */ new Date())
		.notNull(),
	// Appearance, saved per account so every device matches.
	themeMode: varchar('theme_mode', { length: 16 }).default('system').notNull(),
	colorTheme: varchar('color_theme', { length: 16 }).default('dawn').notNull(),
	// Region drives bank / school holidays.
	country: varchar('country', { length: 2 }),
	subdivision: varchar('subdivision', { length: 10 }),
	schoolAuthority: varchar('school_authority', { length: 64 }),
	timezone: varchar('timezone', { length: 64 }).default('Europe/London').notNull(),
	onboarded: boolean('onboarded').default(false).notNull(),
	// Set by staff acting on reports: the account is signed out everywhere and can't sign in again until it's cleared.
	suspendedAt: timestamp('suspended_at', { fsp: 3 }),
	// Minutes counted as busy before and after each busy time when finding free slots (0 = none).
	busyBufferMinutes: int('busy_buffer_minutes').default(0).notNull(),
	// Pushes before a confirmed plan: 'both' (the day before and an hour before), 'day', 'hour' or 'off'.
	eventReminders: varchar('event_reminders', { length: 8 }).default('both').notNull(),
	// "Add to calendar" buttons on plans (off for people who subscribe to their plans instead).
	showAddToCalendar: boolean('show_add_to_calendar').default(true).notNull(),
	// Groups you create start with auto-archive on (archived once their latest plan has passed).
	autoArchiveNewGroups: boolean('auto_archive_new_groups').default(false).notNull(),
	// Push categories turned off (["chat", …]) and quiet hours ({ from: "22:00", to: "07:00", catchUp: true }).
	notificationOff: json('notification_off').$type<string[]>(),
	quietHours: json('quiet_hours').$type<{ from: string; to: string; catchUp?: boolean } | null>(),
	// The first push held back by quiet hours (with catchUp on) since the last catch-up: one summary push is due when they end.
	quietHeldSince: timestamp('quiet_held_since', { fsp: 3 })
});

export const session = mysqlTable(
	'session',
	{
		id: varchar('id', { length: 36 }).primaryKey(),
		expiresAt: timestamp('expires_at', { fsp: 3 }).notNull(),
		token: varchar('token', { length: 255 }).notNull().unique(),
		createdAt: timestamp('created_at', { fsp: 3 }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { fsp: 3 })
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		userId: varchar('user_id', { length: 36 })
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' })
	},
	(table) => [index('session_userId_idx').on(table.userId)]
);

export const account = mysqlTable(
	'account',
	{
		id: varchar('id', { length: 36 }).primaryKey(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: varchar('user_id', { length: 36 })
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: timestamp('access_token_expires_at', { fsp: 3 }),
		refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { fsp: 3 }),
		scope: text('scope'),
		password: text('password'),
		createdAt: timestamp('created_at', { fsp: 3 }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { fsp: 3 })
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull()
	},
	(table) => [index('account_userId_idx').on(table.userId)]
);

export const verification = mysqlTable(
	'verification',
	{
		id: varchar('id', { length: 36 }).primaryKey(),
		identifier: varchar('identifier', { length: 255 }).notNull(),
		value: text('value').notNull(),
		expiresAt: timestamp('expires_at', { fsp: 3 }).notNull(),
		createdAt: timestamp('created_at', { fsp: 3 }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { fsp: 3 })
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull()
	},
	(table) => [index('verification_identifier_idx').on(table.identifier)]
);

export const passkey = mysqlTable(
	'passkey',
	{
		id: varchar('id', { length: 36 }).primaryKey(),
		name: text('name'),
		publicKey: text('public_key').notNull(),
		userId: varchar('user_id', { length: 36 })
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		credentialID: varchar('credential_id', { length: 255 }).notNull(),
		counter: int('counter').notNull(),
		deviceType: text('device_type').notNull(),
		backedUp: boolean('backed_up').notNull(),
		transports: text('transports'),
		createdAt: timestamp('created_at', { fsp: 3 }),
		aaguid: text('aaguid')
	},
	(table) => [index('passkey_userId_idx').on(table.userId), index('passkey_credentialID_idx').on(table.credentialID)]
);

export const userRelations = relations(user, ({ many }) => ({
	sessions: many(session),
	accounts: many(account),
	passkeys: many(passkey)
}));

export const sessionRelations = relations(session, ({ one }) => ({
	user: one(user, {
		fields: [session.userId],
		references: [user.id]
	})
}));

export const accountRelations = relations(account, ({ one }) => ({
	user: one(user, {
		fields: [account.userId],
		references: [user.id]
	})
}));

export const passkeyRelations = relations(passkey, ({ one }) => ({
	user: one(user, {
		fields: [passkey.userId],
		references: [user.id]
	})
}));
