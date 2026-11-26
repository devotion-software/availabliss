import { authed, body, json } from '#lib/server/http';
import { createReport } from '#lib/server/moderation';
import { reportSchema } from '#lib/schemas';

/** Report a message or a person (and optionally block them). */
export const POST = authed(async ({ event, userId }) => json(await createReport(userId, await body(event, reportSchema)), { status: 201 }));
