import './setup';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createGroup } from '#lib/server/groups';
import { deleteMessage, listMessages, sendPoll, sendText } from '#lib/server/chat';
import { uploadAttachment } from '#lib/server/attachments';
import { createReport } from '#lib/server/moderation';
import {
	deleteReportedMessage,
	getReport,
	listReports,
	reopenReport,
	reportFile,
	resolveReport,
	suspendUser,
	unsuspendUser
} from '#lib/server/staff';
import { getObject } from '#lib/server/media';
import { db } from '#lib/server/db';
import { reports, session, user } from '#lib/server/db/schema';
import { apiError, everyDay, fixture } from './fixtures';

const fx = fixture('staff');
afterAll(() => fx.cleanup());

let staff: string, reporter: string, troll: string, group: string;

beforeAll(async () => {
	staff = await fx.user({ name: 'Staff' });
	reporter = await fx.user({ name: 'Sam' });
	troll = await fx.user({ name: 'Rex' });
	group = (await createGroup(reporter, { name: 'Staffed', requirement: everyDay() }, 'UTC')).id;
	await fx.join(group, troll);
});

const pdf = (name: string) => new File(['%PDF-1.4 tiny'], name, { type: 'application/pdf' });
const status = async (id: string) => (await db.query.reports.findFirst({ where: eq(reports.id, id) }))!;

describe('the report queue', () => {
	test('open reports are listed oldest first, with how many reports there are about the person', async () => {
		const a = await createReport(reporter, { messageId: (await sendText(group, troll, 'One')).id, reason: 'spam' });
		await Bun.sleep(5);
		const b = await createReport(reporter, { userId: troll, groupId: group, reason: 'harassment' });
		const open = (await listReports('open')).filter((r) => r.id === a.id || r.id === b.id);
		expect(open.map((r) => r.id)).toEqual([a.id, b.id]);
		expect(open[0]).toMatchObject({ reported: { id: troll, name: 'Rex' }, reporter: { id: reporter }, group: { id: group, name: 'Staffed' } });
		expect(open[0].reportsAboutPerson).toBeGreaterThanOrEqual(2);

		await resolveReport(a.id, staff, 'dismissed', 'Just a joke');
		expect(await status(a.id)).toMatchObject({ status: 'dismissed', resolvedBy: staff, note: 'Just a joke' });
		expect((await getReport(a.id)).resolvedBy).toBe('Staff');
		await reopenReport(a.id, staff);
		expect(await status(a.id)).toMatchObject({ status: 'open', resolvedBy: null });
		await resolveReport(a.id, staff, 'dismissed', null);
		await resolveReport(b.id, staff, 'dismissed', null);
	});
});

describe('deleting a reported message', () => {
	test('shows it as deleted for everyone and closes the report', async () => {
		const m = await sendText(group, troll, 'Nasty');
		const { id } = await createReport(reporter, { messageId: m.id, reason: 'harassment' });
		await deleteReportedMessage(id, staff, null);
		const listed = (await listMessages(group, reporter, null, 50)).messages.find((x) => x.id === m.id)!;
		expect(listed).toMatchObject({ deleted: true, body: null });
		expect(await status(id)).toMatchObject({ status: 'actioned', note: 'Message deleted' });
		expect((await getReport(id)).message).toEqual({ deleted: true });
	});

	test('a poll stops being sent but is kept', async () => {
		const p = await sendPoll(group, troll, { question: 'Rude poll?', options: ['Yes', 'No'], multi: false });
		const { id } = await createReport(reporter, { messageId: p.id, reason: 'inappropriate' });
		await deleteReportedMessage(id, staff, 'Removed');
		const listed = (await listMessages(group, reporter, null, 50)).messages.find((x) => x.id === p.id)!;
		expect(listed).toMatchObject({ deleted: true, poll: null });
		expect((await getReport(id)).snapshot.message?.text).toBe('Rude poll?');
	});
});

describe('evidence', () => {
	test("a reported message's files outlive its deletion until the report is closed", async () => {
		const upload = await uploadAttachment(group, troll, pdf('proof.pdf'));
		const m = await sendText(group, troll, 'See this', null, [upload.id]);
		const { id } = await createReport(reporter, { messageId: m.id, reason: 'inappropriate' });
		const key = (await getReport(id)).snapshot.message!.attachments[0].storageKey;

		await deleteMessage(m.id, troll);
		expect(await getObject(key)).not.toBeNull();
		expect((await reportFile(id, 0)).headers.get('content-type')).toBe('application/pdf');

		await resolveReport(id, staff, 'actioned', 'Seen');
		expect(await getObject(key)).toBeNull();
		expect((await apiError(reportFile(id, 0))).status).toBe(404);
	});

	test('without a report, deleting a message deletes its files as before', async () => {
		const upload = await uploadAttachment(group, troll, pdf('plain.pdf'));
		const m = await sendText(group, troll, 'Plain', null, [upload.id]);
		const [row] = await db.query.messageAttachments.findMany({ where: (a, { eq }) => eq(a.messageId, m.id) });
		await deleteMessage(m.id, troll);
		expect(await getObject(row.storageKey)).toBeNull();
	});
});

describe('suspending', () => {
	test('signs them out everywhere, and can be undone', async () => {
		await db
			.insert(session)
			.values({ id: crypto.randomUUID(), token: crypto.randomUUID(), userId: troll, expiresAt: new Date(Date.now() + 86_400_000) });
		await suspendUser(troll, staff);
		expect((await db.query.user.findFirst({ where: eq(user.id, troll) }))!.suspendedAt).not.toBeNull();
		expect(await db.query.session.findMany({ where: eq(session.userId, troll) })).toEqual([]);
		expect((await apiError(suspendUser(staff, staff))).status).toBe(400);

		await unsuspendUser(troll, staff);
		expect((await db.query.user.findFirst({ where: eq(user.id, troll) }))!.suspendedAt).toBeNull();
	});
});
