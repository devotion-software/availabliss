/**
 * Staff tools for acting on reports (the /admin pages). Staff are the accounts whose email is in
 * STAFF_EMAILS. Every action is logged and recorded on the report (`resolvedBy`, `note`).
 * See docs/MODERATION.md.
 */
import { and, count, desc, eq, inArray, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { ReportReason } from '#lib/types';
import { db } from './db';
import { groups, messages, reports, session, user, type ReportSnapshot } from './db/schema';
import { badRequest, notFound } from './http';
import { env } from './env';
import { log } from './log';
import { deleteMessageAsStaff } from './chat';
import { releaseEvidence } from './moderation';
import { getObject } from './media';

export type ReportStatus = 'open' | 'dismissed' | 'actioned';
export const REPORT_STATUSES: ReportStatus[] = ['open', 'dismissed', 'actioned'];

export function isStaff(account: { email: string } | null | undefined): boolean {
	return !!account && env.staffEmails.includes(account.email.toLowerCase());
}

interface Person {
	id: string;
	name: string;
	email: string;
	suspendedAt: string | null;
}

export interface StaffReport {
	id: string;
	reason: ReportReason;
	details: string | null;
	status: ReportStatus;
	createdAt: string;
	resolvedAt: string | null;
	resolvedBy: string | null;
	note: string | null;
	reporter: Person | null;
	reported: Person | null;
	group: { id: string; name: string } | null;
	messageId: string | null;
	snapshot: ReportSnapshot;
	/** Every report about the reported person, this one included. */
	reportsAboutPerson: number;
}

export interface StaffReportDetail extends StaffReport {
	/** The reported message as it is now: null when there wasn't one, or it's gone with its group. */
	message: { deleted: boolean } | null;
	/** Earlier and later reports about the same person. */
	others: Pick<StaffReport, 'id' | 'reason' | 'status' | 'createdAt'>[];
}

const reporter = alias(user, 'reporter');
const reported = alias(user, 'reported');
const resolver = alias(user, 'resolver');

const columns = {
	report: reports,
	reporter: { id: reporter.id, name: reporter.name, email: reporter.email, suspendedAt: reporter.suspendedAt },
	reported: { id: reported.id, name: reported.name, email: reported.email, suspendedAt: reported.suspendedAt },
	groupName: groups.name,
	resolverName: resolver.name
};

type Row = {
	report: typeof reports.$inferSelect;
	reporter: { id: string; name: string; email: string; suspendedAt: Date | null } | null;
	reported: { id: string; name: string; email: string; suspendedAt: Date | null } | null;
	groupName: string | null;
	resolverName: string | null;
};

function baseQuery() {
	return db
		.select(columns)
		.from(reports)
		.leftJoin(reporter, eq(reporter.id, reports.reporterId))
		.leftJoin(reported, eq(reported.id, reports.reportedUserId))
		.leftJoin(groups, eq(groups.id, reports.groupId))
		.leftJoin(resolver, eq(resolver.id, reports.resolvedBy));
}

const person = (p: Row['reporter']): Person | null => (p ? { ...p, suspendedAt: p.suspendedAt?.toISOString() ?? null } : null);

async function countsAbout(userIds: string[]): Promise<Map<string, number>> {
	if (!userIds.length) return new Map();
	const rows = await db
		.select({ id: reports.reportedUserId, n: count() })
		.from(reports)
		.where(inArray(reports.reportedUserId, userIds))
		.groupBy(reports.reportedUserId);
	return new Map(rows.map((r) => [r.id!, Number(r.n)]));
}

function toReport(r: Row, counts: Map<string, number>): StaffReport {
	return {
		id: r.report.id,
		reason: r.report.reason,
		details: r.report.details,
		status: r.report.status,
		createdAt: r.report.createdAt.toISOString(),
		resolvedAt: r.report.resolvedAt?.toISOString() ?? null,
		resolvedBy: r.resolverName,
		note: r.report.note,
		reporter: person(r.reporter),
		reported: person(r.reported),
		group: r.report.groupId && r.groupName ? { id: r.report.groupId, name: r.groupName } : null,
		messageId: r.report.messageId,
		snapshot: r.report.snapshot,
		reportsAboutPerson: r.report.reportedUserId ? (counts.get(r.report.reportedUserId) ?? 1) : 1
	};
}

/** Reports in a status (open ones oldest first, so the longest-waiting come first; the rest newest first). */
export async function listReports(status: ReportStatus | 'all', limit = 100): Promise<StaffReport[]> {
	const rows: Row[] = await baseQuery()
		.where(status === 'all' ? undefined : eq(reports.status, status))
		.orderBy(status === 'open' ? reports.createdAt : desc(reports.createdAt))
		.limit(limit);
	const counts = await countsAbout([...new Set(rows.flatMap((r) => (r.report.reportedUserId ? [r.report.reportedUserId] : [])))]);
	return rows.map((r) => toReport(r, counts));
}

export async function openReportCount(): Promise<number> {
	const [row] = await db.select({ n: count() }).from(reports).where(eq(reports.status, 'open'));
	return Number(row?.n ?? 0);
}

export async function getReport(id: string): Promise<StaffReportDetail> {
	const [row]: Row[] = await baseQuery().where(eq(reports.id, id)).limit(1);
	if (!row) throw notFound('Report not found');
	const reportedId = row.report.reportedUserId;
	const [counts, message, others] = await Promise.all([
		countsAbout(reportedId ? [reportedId] : []),
		row.report.messageId ? db.query.messages.findFirst({ where: eq(messages.id, row.report.messageId), columns: { deletedAt: true } }) : null,
		reportedId
			? db
					.select({ id: reports.id, reason: reports.reason, status: reports.status, createdAt: reports.createdAt })
					.from(reports)
					.where(and(eq(reports.reportedUserId, reportedId), ne(reports.id, id)))
					.orderBy(desc(reports.createdAt))
					.limit(50)
			: []
	]);
	return {
		...toReport(row, counts),
		message: message ? { deleted: message.deletedAt !== null } : null,
		others: others.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() }))
	};
}

/** Closes a report as dismissed (nothing wrong) or actioned (something was done), with a note. */
export async function resolveReport(id: string, staffId: string, status: 'dismissed' | 'actioned', note: string | null): Promise<void> {
	const row = await db.query.reports.findFirst({ where: eq(reports.id, id) });
	if (!row) throw notFound('Report not found');
	await db
		.update(reports)
		.set({ status, note: note || row.note, resolvedAt: new Date(), resolvedBy: staffId })
		.where(eq(reports.id, id));
	log.info('staff', `report ${status}`, { reportId: id, staffId });
	if (row.messageId) await releaseEvidence(row.messageId);
}

/** Opens a closed report again (a mistake, or it needs another look). */
export async function reopenReport(id: string, staffId: string): Promise<void> {
	await db.update(reports).set({ status: 'open', resolvedAt: null, resolvedBy: null }).where(eq(reports.id, id));
	log.info('staff', 'report reopened', { reportId: id, staffId });
}

/** Deletes the reported message for everyone, then closes the report as actioned. */
export async function deleteReportedMessage(id: string, staffId: string, note: string | null): Promise<void> {
	const row = await db.query.reports.findFirst({ where: eq(reports.id, id) });
	if (!row) throw notFound('Report not found');
	if (!row.messageId) throw badRequest('This report is about a person, not a message');
	const message = await db.query.messages.findFirst({ where: eq(messages.id, row.messageId), columns: { id: true } });
	if (message) await deleteMessageAsStaff(row.messageId);
	log.info('staff', 'reported message deleted', { reportId: id, messageId: row.messageId, staffId });
	await resolveReport(id, staffId, 'actioned', note || 'Message deleted');
}

/** Suspends an account: signed out everywhere at once, and every sign-in is refused (auth.ts). */
export async function suspendUser(userId: string, staffId: string): Promise<void> {
	if (userId === staffId) throw badRequest("You can't suspend yourself");
	const [res] = await db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, userId));
	if (!res.affectedRows) throw notFound('Account not found');
	await db.delete(session).where(eq(session.userId, userId));
	log.info('staff', 'account suspended', { userId, staffId });
}

export async function unsuspendUser(userId: string, staffId: string): Promise<void> {
	await db.update(user).set({ suspendedAt: null }).where(eq(user.id, userId));
	log.info('staff', 'account unsuspended', { userId, staffId });
}

const TYPES: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	gif: 'image/gif',
	webp: 'image/webp',
	mp4: 'video/mp4',
	m4v: 'video/mp4',
	mov: 'video/quicktime',
	pdf: 'application/pdf'
};

/**
 * One of a reported message's files, kept with the report (even after the message was deleted, until
 * the report is resolved). Images, videos and PDFs open in the browser; anything else downloads.
 */
export async function reportFile(id: string, index: number): Promise<Response> {
	const row = await db.query.reports.findFirst({ where: eq(reports.id, id), columns: { snapshot: true } });
	const file = row?.snapshot.message?.attachments[index];
	if (!file) throw notFound('File not found');
	const object = await getObject(file.storageKey);
	if (!object) throw notFound('That file has been deleted');
	const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
	const type = TYPES[ext];
	object.headers.set('content-type', type ?? 'application/octet-stream');
	object.headers.set('content-disposition', `${type ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
	object.headers.set('x-content-type-options', 'nosniff');
	object.headers.set('cache-control', 'private, no-store');
	return new Response(object.body as BodyInit, { status: object.status, headers: object.headers });
}
