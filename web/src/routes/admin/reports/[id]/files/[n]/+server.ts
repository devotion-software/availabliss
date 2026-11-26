import { error } from '@sveltejs/kit';
import { ApiError } from '#lib/server/http';
import { isStaff, reportFile } from '#lib/server/staff';
import type { RequestHandler } from './$types';

/** A file from a reported message, for staff only. */
export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user || !isStaff(locals.user)) error(404, 'Not found');
	const index = Number(params.n);
	if (!Number.isInteger(index) || index < 0) error(404, 'Not found');
	try {
		return await reportFile(params.id, index);
	} catch (err) {
		if (err instanceof ApiError) error(err.status, err.message);
		throw err;
	}
};
