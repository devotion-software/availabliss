import { error, fail } from '@sveltejs/kit';
import { ApiError } from '#lib/server/http';
import { deleteReportedMessage, getReport, isStaff, reopenReport, resolveReport, suspendUser, unsuspendUser } from '#lib/server/staff';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, depends }) => {
	depends('admin:report');
	try {
		return { report: await getReport(params.id) };
	} catch (err) {
		if (err instanceof ApiError && err.status === 404) error(404, 'Report not found');
		throw err;
	}
};

/** The signed-in staff member's id. Actions don't run the layout's check, so each one asks. */
function staffId(locals: App.Locals): string {
	if (!locals.user || !isStaff(locals.user)) error(404, 'Not found');
	return locals.user.id;
}

const noteOf = async (request: Request) => {
	const form = await request.formData();
	return (
		String(form.get('note') ?? '')
			.trim()
			.slice(0, 2000) || null
	);
};

/** Runs a staff action, turning expected errors into a message on the page. */
async function run(action: () => Promise<unknown>, done: string) {
	try {
		await action();
		return { done };
	} catch (err) {
		if (err instanceof ApiError) return fail(err.status, { error: err.message });
		throw err;
	}
}

export const actions: Actions = {
	dismiss: async ({ locals, params, request }) => {
		const id = staffId(locals);
		const note = await noteOf(request);
		return run(() => resolveReport(params.id, id, 'dismissed', note), 'Report dismissed');
	},
	resolve: async ({ locals, params, request }) => {
		const id = staffId(locals);
		const note = await noteOf(request);
		if (!note) return fail(400, { error: 'Say what you did in the note' });
		return run(() => resolveReport(params.id, id, 'actioned', note), 'Report closed as actioned');
	},
	deleteMessage: async ({ locals, params, request }) => {
		const id = staffId(locals);
		const note = await noteOf(request);
		return run(() => deleteReportedMessage(params.id, id, note), 'Message deleted and report closed');
	},
	suspend: async ({ locals, params, request }) => {
		const id = staffId(locals);
		const note = await noteOf(request);
		const report = await getReport(params.id);
		if (!report.reported) return fail(400, { error: 'That account no longer exists' });
		const target = report.reported.id;
		return run(async () => {
			await suspendUser(target, id);
			if (report.status === 'open') await resolveReport(params.id, id, 'actioned', note || 'Account suspended');
		}, `${report.reported.name} is suspended`);
	},
	unsuspend: async ({ locals, params }) => {
		const id = staffId(locals);
		const report = await getReport(params.id);
		if (!report.reported) return fail(400, { error: 'That account no longer exists' });
		const target = report.reported;
		return run(() => unsuspendUser(target.id, id), `${target.name} can sign in again`);
	},
	reopen: async ({ locals, params }) => {
		const id = staffId(locals);
		return run(() => reopenReport(params.id, id), 'Report reopened');
	}
};
