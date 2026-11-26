/**
 * Reporting messages and people, and blocking people (App Store guideline 1.2, Google Play's
 * user-generated content policy). Reports are emailed to the operator to act on; blocking hides
 * the blocked person's messages in the blocker's apps and stops their pushes and nudges.
 */
import { and, desc, eq, inArray, isNull, notInArray, or, type Column } from 'drizzle-orm';
import { deleteKeys } from './media';
import { alias } from 'drizzle-orm/mysql-core';
import type { BlockedUser, ReportReason, ReportResult } from '#lib/types';
import { db } from './db';
import { groupMembers, groups, messageAttachments, messages, polls, reports, user, userBlocks, type ReportSnapshot } from './db/schema';
import { badRequest, notFound } from './http';
import { newId } from './ids';
import { memberName, requireMember } from './groups';
import { publishToUsers } from './realtime';
import { mediaUrl } from './media-urls';
import { sendReportEmail } from './email';
import { env } from './env';
import { log } from './log';

/** Whether two people are in at least one group together. */
async function shareAGroup(a: string, b: string): Promise<boolean> {
	const other = alias(groupMembers, 'other');
	const [row] = await db
		.select({ groupId: groupMembers.groupId })
		.from(groupMembers)
		.innerJoin(other, and(eq(other.groupId, groupMembers.groupId), eq(other.userId, b)))
		.where(eq(groupMembers.userId, a))
		.limit(1);
	return !!row;
}

// ─── Blocking ─────────────────────────────────────────────────────────────

/** Ids of everyone this user blocked. */
export async function blockedIds(userId: string): Promise<string[]> {
	const rows = await db.select({ id: userBlocks.blockedId }).from(userBlocks).where(eq(userBlocks.blockerId, userId));
	return rows.map((r) => r.id);
}

/** A condition leaving out rows by people in `blocked` (rows with no author, like a deleted account's, stay). */
export const notByBlocked = (author: Column, blocked: string[]) => (blocked.length ? or(isNull(author), notInArray(author, blocked)) : undefined);

/** Of `userIds`, the ones who blocked `actorId` (they get no pushes or Activity from them). */
export async function whoBlocked(actorId: string, userIds: string[]): Promise<Set<string>> {
	if (!userIds.length) return new Set();
	const rows = await db
		.select({ id: userBlocks.blockerId })
		.from(userBlocks)
		.where(and(eq(userBlocks.blockedId, actorId), inArray(userBlocks.blockerId, userIds)));
	return new Set(rows.map((r) => r.id));
}

/** Everyone this user blocked, most recent first (GET /me/blocked). */
export async function listBlocked(userId: string): Promise<BlockedUser[]> {
	const rows = await db
		.select({ id: user.id, name: user.name, username: user.username, image: user.image, blockedAt: userBlocks.createdAt })
		.from(userBlocks)
		.innerJoin(user, eq(user.id, userBlocks.blockedId))
		.where(eq(userBlocks.blockerId, userId))
		.orderBy(desc(userBlocks.createdAt));
	return rows.map((r) => ({ id: r.id, name: r.name, username: r.username, image: mediaUrl(r.image ?? null), blockedAt: r.blockedAt.toISOString() }));
}

/** Tells the blocker's other devices, so every app hides (or shows again) the same people. */
async function publishBlocks(userId: string) {
	publishToUsers([userId], { type: 'blocks.changed', groupId: null, payload: { blockedUserIds: await blockedIds(userId) } });
}

/** Blocks someone you share a group with (or already blocked). Blocking twice changes nothing. */
export async function blockUser(userId: string, targetId: string): Promise<void> {
	if (targetId === userId) throw badRequest("You can't block yourself");
	const already = await db.query.userBlocks.findFirst({ where: and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, targetId)) });
	if (already) return;
	// Only people you've come across: blocking isn't a way to find out who has an account.
	if (!(await shareAGroup(userId, targetId))) throw notFound('Person not found');
	await db
		.insert(userBlocks)
		.values({ blockerId: userId, blockedId: targetId })
		.onDuplicateKeyUpdate({ set: { blockerId: userId } });
	await publishBlocks(userId);
}

/** Unblocks someone. No change if they weren't blocked. */
export async function unblockUser(userId: string, targetId: string): Promise<void> {
	const [res] = await db.delete(userBlocks).where(and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, targetId)));
	if (res.affectedRows) await publishBlocks(userId);
}

// ─── Reporting ────────────────────────────────────────────────────────────

export interface ReportInput {
	messageId?: string;
	userId?: string;
	groupId?: string;
	reason: ReportReason;
	details?: string;
	block?: boolean;
}

const REASON_LABELS: Record<ReportReason, string> = {
	spam: 'Spam',
	harassment: 'Harassment or bullying',
	inappropriate: 'Inappropriate content',
	impersonation: 'Pretending to be someone else',
	other: 'Something else'
};

/** What a message said and carried, kept with the report. */
async function messageSnapshot(row: typeof messages.$inferSelect): Promise<NonNullable<ReportSnapshot['message']>> {
	const [files, poll] = await Promise.all([
		db
			.select({
				kind: messageAttachments.kind,
				name: messageAttachments.name,
				storageKey: messageAttachments.storageKey,
				thumbKey: messageAttachments.thumbKey
			})
			.from(messageAttachments)
			.where(eq(messageAttachments.messageId, row.id)),
		row.pollId ? db.query.polls.findFirst({ where: eq(polls.id, row.pollId), columns: { question: true } }) : null
	]);
	return {
		kind: row.kind,
		text: row.body ?? poll?.question ?? null,
		createdAt: row.createdAt.toISOString(),
		attachments: files,
		location: row.location ?? null
	};
}

/**
 * Reports a message (and so its author) or a person, optionally blocking them too. The report
 * keeps a snapshot of the message, and the operator is emailed (REPORTS_EMAIL).
 */
export async function createReport(reporterId: string, input: ReportInput): Promise<ReportResult> {
	let reportedId: string;
	let groupId: string | null = null;
	let snapshotMessage: ReportSnapshot['message'];

	if (input.messageId) {
		const row = await db.query.messages.findFirst({ where: eq(messages.id, input.messageId) });
		if (!row) throw notFound('Message not found');
		await requireMember(row.groupId, reporterId);
		if (!row.authorId || row.kind === 'system') throw badRequest("Group updates can't be reported");
		if (row.authorId === reporterId) throw badRequest("You can't report your own message");
		if (row.deletedAt) throw badRequest('That message was deleted');
		reportedId = row.authorId;
		groupId = row.groupId;
		snapshotMessage = await messageSnapshot(row);
	} else {
		reportedId = input.userId!;
		if (reportedId === reporterId) throw badRequest("You can't report yourself");
		if (input.groupId) {
			await requireMember(input.groupId, reporterId);
			const inGroup = await db.query.groupMembers.findFirst({
				where: and(eq(groupMembers.groupId, input.groupId), eq(groupMembers.userId, reportedId))
			});
			if (!inGroup) throw notFound('Person not found');
			groupId = input.groupId;
		} else if (!(await shareAGroup(reporterId, reportedId))) {
			const blocked = await db.query.userBlocks.findFirst({ where: and(eq(userBlocks.blockerId, reporterId), eq(userBlocks.blockedId, reportedId)) });
			if (!blocked) throw notFound('Person not found');
		}
	}

	const [reportedName, reporterName, group] = await Promise.all([
		groupId
			? memberName(groupId, reportedId)
			: db.query.user.findFirst({ where: eq(user.id, reportedId), columns: { name: true } }).then((u) => u?.name ?? null),
		db.query.user.findFirst({ where: eq(user.id, reporterId), columns: { name: true, email: true } }),
		groupId ? db.query.groups.findFirst({ where: eq(groups.id, groupId), columns: { name: true } }) : null
	]);

	const id = newId();
	const snapshot: ReportSnapshot = { userName: reportedName, groupName: group?.name ?? null, ...(snapshotMessage && { message: snapshotMessage }) };
	await db.insert(reports).values({
		id,
		reporterId,
		reportedUserId: reportedId,
		groupId,
		messageId: input.messageId ?? null,
		reason: input.reason,
		details: input.details || null,
		snapshot
	});

	// Reporting someone you no longer share a group with can't block them (they're found already blocked).
	if (input.block) await blockUser(reporterId, reportedId).catch(() => undefined);
	const blocked = !!(await db.query.userBlocks.findFirst({ where: and(eq(userBlocks.blockerId, reporterId), eq(userBlocks.blockedId, reportedId)) }));

	log.info('moderation', 'report received', { reportId: id, reason: input.reason, message: !!input.messageId });
	if (env.email.reportsTo) {
		const files = snapshotMessage?.attachments.length ? ` [${snapshotMessage.attachments.map((a) => `${a.kind}: ${a.name}`).join(', ')}]` : '';
		// Best effort: the report is saved either way.
		void sendReportEmail(env.email.reportsTo, {
			id,
			reporter: `${reporterName?.name ?? 'Someone'} <${reporterName?.email ?? reporterId}> (${reporterId})`,
			reported: `${reportedName ?? 'Someone'} (${reportedId})`,
			group: group ? `${group.name} (${groupId})` : null,
			reason: REASON_LABELS[input.reason],
			details: input.details || null,
			content: snapshotMessage ? `${snapshotMessage.text ?? ''}${files}`.trim() || `(${snapshotMessage.kind})` : null
		}).catch((err) => log.warn('moderation', 'report email failed', { err, reportId: id }));
	} else {
		log.warn('moderation', 'REPORTS_EMAIL is not set: nobody was emailed about this report', { reportId: id });
	}
	return { id, blocked };
}

// ─── Evidence ─────────────────────────────────────────────────────────────

/** Whether a message has a report nobody has dealt with yet (its files are kept if it's deleted). */
export async function hasOpenReport(messageId: string): Promise<boolean> {
	return !!(await db.query.reports.findFirst({ where: and(eq(reports.messageId, messageId), eq(reports.status, 'open')), columns: { id: true } }));
}

/**
 * Once a message has no open reports, deletes the files its reports kept after the message was
 * deleted. Files still attached to a live message are left alone.
 */
export async function releaseEvidence(messageId: string): Promise<void> {
	if (await hasOpenReport(messageId)) return;
	const rows = await db.select({ snapshot: reports.snapshot }).from(reports).where(eq(reports.messageId, messageId));
	const keys = [
		...new Set(rows.flatMap((r) => r.snapshot.message?.attachments.flatMap((a) => (a.thumbKey ? [a.storageKey, a.thumbKey] : [a.storageKey])) ?? []))
	];
	if (!keys.length) return;
	const live = await db
		.select({ storageKey: messageAttachments.storageKey, thumbKey: messageAttachments.thumbKey })
		.from(messageAttachments)
		.where(eq(messageAttachments.messageId, messageId));
	const inUse = new Set(live.flatMap((a) => (a.thumbKey ? [a.storageKey, a.thumbKey] : [a.storageKey])));
	const gone = keys.filter((k) => !inUse.has(k));
	if (gone.length) await deleteKeys(gone);
}
