import { authed, noContent } from '#lib/server/http';
import { blockUser, unblockUser } from '#lib/server/moderation';

/** Block someone you share a group with. */
export const PUT = authed<{ userId: string }>(async ({ params, userId }) => {
	await blockUser(userId, params.userId);
	return noContent();
});

/** Unblock them. */
export const DELETE = authed<{ userId: string }>(async ({ params, userId }) => {
	await unblockUser(userId, params.userId);
	return noContent();
});
