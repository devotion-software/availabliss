import { error, redirect } from '@sveltejs/kit';
import { isStaff, openReportCount } from '#lib/server/staff';
import type { LayoutServerLoad } from './$types';

/** Staff only (STAFF_EMAILS). Anyone else gets a 404, so the pages don't advertise themselves. */
export const load: LayoutServerLoad = async ({ locals, url, depends }) => {
	if (!locals.user) redirect(302, `/signin?next=${encodeURIComponent(url.pathname + url.search)}`);
	if (!isStaff(locals.user)) error(404, 'Not found');
	depends('admin:counts');
	return { staffName: locals.user.name, openReports: await openReportCount() };
};
