/**
 * Reporting and blocking (docs/API.md, Reporting and blocking). `blocked` holds the ids of the
 * people you blocked: loaded once in the app layout, kept current by `blocks.changed`, and read by
 * the chat to collapse their messages.
 */
import type { BlockedUser, ReportReason, ReportResult } from '#lib/types';
import { api, ApiError } from './api';
import { live } from './live.svelte';

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
	spam: 'Spam',
	harassment: 'Harassment or bullying',
	inappropriate: 'Inappropriate content',
	impersonation: 'Pretending to be someone else',
	other: 'Something else'
};

export const BLOCKED_MESSAGE = 'Message from someone you blocked';
export const BLOCKED_QUOTE = 'Blocked message';

export interface ReportInput {
	messageId?: string;
	userId?: string;
	groupId?: string;
	reason: ReportReason;
	details?: string;
	block?: boolean;
}

export const listBlocked = () => api.get<{ blocked: BlockedUser[] }>('/me/blocked').then((r) => r.blocked);

class Blocked {
	#ids = $state<ReadonlySet<string>>(new Set());

	has(userId: string | null | undefined): boolean {
		return !!userId && this.#ids.has(userId);
	}

	get ids(): ReadonlySet<string> {
		return this.#ids;
	}

	set(ids: Iterable<string>) {
		this.#ids = new Set(ids);
	}

	/** Loads who you've blocked; an older server without blocking (404) means nobody. */
	async load() {
		try {
			this.set((await listBlocked()).map((b) => b.id));
		} catch (err) {
			if (!(err instanceof ApiError && err.status === 404)) throw err;
			this.set([]);
		}
	}

	/** Follows blocks made on your other devices. Returns the unsubscribe function. */
	listen() {
		return live.on(['blocks.changed'], (e) => this.set((e.payload as { blockedUserIds: string[] }).blockedUserIds));
	}

	async block(userId: string) {
		await api.put(`/me/blocked/${userId}`, {});
		this.set([...this.#ids, userId]);
	}

	async unblock(userId: string) {
		await api.del(`/me/blocked/${userId}`);
		this.set([...this.#ids].filter((id) => id !== userId));
	}

	/** Reports a message or a person; `personId` is who's reported (a message's author). */
	async report(input: ReportInput, personId: string): Promise<ReportResult> {
		const result = await api.post<ReportResult>('/reports', input);
		if (result.blocked && !this.has(personId)) this.set([...this.#ids, personId]);
		return result;
	}
}

export const blocked = new Blocked();
