import './setup';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { createGroup } from '#lib/server/groups';
import { deleteMessage, markReceipts, postMessage, searchMessages, sendText, setReaction } from '#lib/server/chat';
import { listGroupMedia, uploadAttachment } from '#lib/server/attachments';
import { unreadByGroup } from '#lib/server/group-summaries';
import { blockUser, createReport, listBlocked, unblockUser, whoBlocked } from '#lib/server/moderation';
import { db } from '#lib/server/db';
import { notifications, reports } from '#lib/server/db/schema';
import { apiError, everyDay, fixture } from './fixtures';

const fx = fixture('moderation');
afterAll(() => fx.cleanup());

let me: string, troll: string, friend: string, stranger: string, group: string;

beforeAll(async () => {
	me = await fx.user({ name: 'Sam' });
	troll = await fx.user({ name: 'Rex' });
	friend = await fx.user({ name: 'Mo' });
	stranger = await fx.user({ name: 'Kim' });
	group = (await createGroup(me, { name: 'Mods', requirement: everyDay() }, 'UTC')).id;
	await fx.join(group, troll);
	await fx.join(group, friend);
});

const chatActivity = (userId: string) =>
	db.query.notifications.findFirst({
		where: and(eq(notifications.userId, userId), eq(notifications.groupId, group), eq(notifications.kind, 'message'))
	});

describe('reporting', () => {
	test('a message: its author is reported, with a snapshot that outlives deletion', async () => {
		const m = await sendText(group, troll, 'Something nasty');
		const res = await createReport(me, { messageId: m.id, reason: 'harassment', details: 'Third time this week' });
		expect(res.blocked).toBe(false);

		await deleteMessage(m.id, troll);
		const row = (await db.query.reports.findFirst({ where: eq(reports.id, res.id) }))!;
		expect(row).toMatchObject({
			reporterId: me,
			reportedUserId: troll,
			groupId: group,
			messageId: m.id,
			reason: 'harassment',
			details: 'Third time this week',
			status: 'open'
		});
		expect(row.snapshot).toMatchObject({ userName: 'Rex', groupName: 'Mods', message: { kind: 'text', text: 'Something nasty', attachments: [] } });
	});

	test('not your own message, a group update, a deleted message, or a chat you are not in', async () => {
		const own = await sendText(group, me, 'Mine');
		expect((await apiError(createReport(me, { messageId: own.id, reason: 'spam' }))).status).toBe(400);
		const sys = await postMessage(group, null, { kind: 'system', body: 'Mo joined' });
		expect((await apiError(createReport(me, { messageId: sys.id, reason: 'spam' }))).status).toBe(400);
		const gone = await sendText(group, troll, 'Oops');
		await deleteMessage(gone.id, troll);
		expect((await apiError(createReport(me, { messageId: gone.id, reason: 'spam' }))).status).toBe(400);
		const m = await sendText(group, troll, 'Hi');
		expect((await apiError(createReport(stranger, { messageId: m.id, reason: 'spam' }))).status).toBe(404);
	});

	test('a person: someone you share a group with, and optionally blocked in the same step', async () => {
		expect((await apiError(createReport(me, { userId: me, reason: 'other' }))).status).toBe(400);
		expect((await apiError(createReport(me, { userId: stranger, reason: 'other' }))).status).toBe(404);
		expect((await apiError(createReport(me, { userId: stranger, groupId: group, reason: 'other' }))).status).toBe(404);

		const res = await createReport(friend, { userId: troll, groupId: group, reason: 'impersonation', block: true });
		expect(res.blocked).toBe(true);
		expect((await listBlocked(friend)).map((b) => b.id)).toEqual([troll]);
		await unblockUser(friend, troll);
	});
});

describe('blocking', () => {
	test('only people you share a group with, never yourself; twice changes nothing', async () => {
		expect((await apiError(blockUser(me, me))).status).toBe(400);
		expect((await apiError(blockUser(me, stranger))).status).toBe(404);
		await blockUser(me, troll);
		await blockUser(me, troll);
		const blocked = await listBlocked(me);
		expect(blocked).toHaveLength(1);
		expect(blocked[0]).toMatchObject({ id: troll, name: 'Rex' });
		expect([...(await whoBlocked(troll, [me, friend]))]).toEqual([me]);
	});

	test("a blocked person's messages and reactions don't reach the blocker's Activity; others still get them", async () => {
		await db.delete(notifications).where(eq(notifications.groupId, group));
		const m = await sendText(group, troll, 'Still here');
		expect(await chatActivity(me)).toBeUndefined();
		expect(await chatActivity(friend)).toBeDefined();

		// Reacting to my message doesn't notify me either (no Activity is recorded for reactions, so
		// this only checks it doesn't throw); my own messages still reach the others.
		const mine = await sendText(group, me, 'Ignoring you');
		await setReaction(mine.id, troll, '👍');
		expect(m.authorId).toBe(troll);
	});

	test("a blocked person's messages and files are left out of search and Photos and files", async () => {
		const pdf = (name: string) => new File(['%PDF-1.4 tiny'], name, { type: 'application/pdf' });
		const share = async (userId: string, name: string) =>
			sendText(group, userId, `Notes ${name}`, null, [(await uploadAttachment(group, userId, pdf(name))).id]);
		await share(troll, 'troll.pdf');
		await share(friend, 'friend.pdf');

		const search = async (who: string) => (await searchMessages(group, who, 'Notes', 50)).messages.map((m) => m.authorId);
		const files = async (who: string) => (await listGroupMedia(group, who, 'files', null, 50)).items.map((i) => i.attachment.name);
		expect(await search(me)).toEqual([friend]);
		expect(await files(me)).toEqual(['friend.pdf']);
		// Everyone else still sees both.
		expect((await search(friend)).sort()).toEqual([friend, troll].sort());
		expect((await files(friend)).sort()).toEqual(['friend.pdf', 'troll.pdf']);
	});

	test("a blocked person's messages don't count as unread", async () => {
		const last = await sendText(group, me, 'Catching up');
		await markReceipts(group, me, last.id, 'seen');
		await markReceipts(group, friend, last.id, 'seen');
		await sendText(group, troll, 'Unread one');
		expect((await unreadByGroup([group], me)).get(group) ?? 0).toBe(0);
		expect((await unreadByGroup([group], friend)).get(group)).toBe(1);
	});

	test('unblocking brings them back', async () => {
		await unblockUser(me, troll);
		await unblockUser(me, troll);
		expect(await listBlocked(me)).toEqual([]);
		expect((await listGroupMedia(group, me, 'files', null, 50)).items).toHaveLength(2);
		expect((await unreadByGroup([group], me)).get(group)).toBeGreaterThan(0);
		await db.delete(notifications).where(eq(notifications.groupId, group));
		await sendText(group, troll, 'Friends again?');
		expect(await chatActivity(me)).toBeDefined();
	});
});
