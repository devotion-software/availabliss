import { authed, json } from '#lib/server/http';
import { listBlocked } from '#lib/server/moderation';

/** Everyone you blocked. */
export const GET = authed(async ({ userId }) => json({ blocked: await listBlocked(userId) }));
