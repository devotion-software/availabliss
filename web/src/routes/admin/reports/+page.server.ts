import { listReports, REPORT_STATUSES, type ReportStatus } from '#lib/server/staff';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, depends }) => {
	depends('admin:reports');
	const asked = url.searchParams.get('status');
	const status: ReportStatus | 'all' = asked === 'all' || REPORT_STATUSES.includes(asked as ReportStatus) ? (asked as ReportStatus | 'all') : 'open';
	return { status, reports: await listReports(status) };
};
